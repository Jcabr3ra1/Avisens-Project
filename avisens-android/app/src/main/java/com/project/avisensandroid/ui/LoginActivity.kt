package com.project.avisensandroid.ui

import android.content.Intent
import android.graphics.Rect
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import android.util.Log
import android.os.Bundle
import android.text.method.HideReturnsTransformationMethod
import android.text.method.PasswordTransformationMethod
import android.view.View
import android.view.MotionEvent
import android.view.inputmethod.InputMethodManager
import android.content.Context
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.animation.DecelerateInterpolator
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPasswordOption
import androidx.credentials.PrepareGetCredentialResponse
import androidx.credentials.PasswordCredential
import androidx.credentials.CreatePasswordRequest
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.CreateCredentialException
import androidx.lifecycle.lifecycleScope
import com.project.avisensandroid.R
import com.project.avisensandroid.controller.OfflineCache
import com.project.avisensandroid.controller.RegistroHttp
import com.project.avisensandroid.controller.RetrofitClient
import com.project.avisensandroid.controller.SesionExpirada
import com.project.avisensandroid.databinding.ActivityLoginBinding
import com.project.avisensandroid.model.LoginRequest
import com.project.avisensandroid.model.ResultadoLogin
import com.project.avisensandroid.model.UserRole
import com.project.avisensandroid.model.UserSession
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.io.IOException

class LoginActivity : AperturaReanudableActivity() {
    companion object {
        const val EXTRA_ADMIN_NO_PERMITIDO = "admin_no_permitido"
        private const val MENSAJE_ADMIN =
            "Usuario o contraseña incorrectos."
    }

    private fun rolMovilPermitido(): Boolean =
        UserSession.role(this) == UserRole.PROPIETARIO ||
                UserSession.role(this) == UserRole.OPERARIO


    private lateinit var binding: ActivityLoginBinding

    private var videoPlayer: MediaPlayer? = null
    private var videoSurface: Surface? = null
    private var videoActivo = false
    private var videoAncho = 0
    private var videoAlto = 0

    private var passwordVisible = false
    private val gestorCredenciales by lazy { CredentialManager.create(this) }
    private var consultaPreparada: PrepareGetCredentialResponse? = null
    private var sinCredencialesPreparadas = false
    private var consultandoCredenciales = false
    private var selectorSolicitado = false
    private var campoTecladoPendiente: View? = null
    private var intentoTeclado = 0
    private var credencialSeleccionada: PasswordCredential? = null

    // Control del teclado.
    private var tecladoVisible = false
    private var alturaNormalVentana = 0

    private var listenerTeclado:
            ViewTreeObserver.OnGlobalLayoutListener? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        RetrofitClient.inicializar(applicationContext)

        // Android ajusta la ventana al abrir el teclado.
        window.setSoftInputMode(
            WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE or
                    WindowManager.LayoutParams.SOFT_INPUT_STATE_UNCHANGED
        )

        binding = ActivityLoginBinding.inflate(layoutInflater)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            binding.root.importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        }
        setContentView(binding.root)
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            getSystemService(android.view.autofill.AutofillManager::class.java)?.cancel()
        }

        configurarPassword()
        configurarDesplazamientoTeclado()

        val administradorGuardado = UserSession.role(this) == UserRole.ADMINISTRADOR
        if (administradorGuardado) {
            val refreshToken = UserSession.refreshToken(this)
            UserSession.clear(this)
            if (!refreshToken.isNullOrBlank()) {
                RetrofitClient.cerrarSesionRemota(refreshToken)
            }
        }

        // Reutilizar únicamente una sesión previamente autenticada.
        if (
            !intent.getBooleanExtra(
                SesionExpirada.EXTRA_SESION_EXPIRADA,
                false
            ) &&
            UserSession.isLoggedIn(this) &&
            rolMovilPermitido()
        ) {
            abrirSesionGuardada()
            return
        }

        if (
            intent.getBooleanExtra(
                SesionExpirada.EXTRA_SESION_EXPIRADA,
                false
            )
        ) {
            binding.txtError.text =
                "Tu sesión expiró. Inicia sesión nuevamente."
        }

        if (administradorGuardado || intent.getBooleanExtra(EXTRA_ADMIN_NO_PERMITIDO, false)) {
            binding.txtError.text = MENSAJE_ADMIN
        }

        configurarVideoLogin()

        if (savedInstanceState == null) {
            animarEntradaLogin()
        }

        configurarSelectorCredenciales()
        prepararCredencialesEnSegundoPlano()

        binding.txtRecuperar.setOnClickListener {
            if (binding.btnEntrar.isEnabled) {
                startActivity(Intent(this, RecuperacionActivity::class.java).apply {
                    putExtra("username", binding.etCorreo.text.toString().trim())
                })
            }
        }

        binding.btnEntrar.setOnClickListener {
            hacerLogin()
        }
    }

    private fun solicitudCredenciales() = GetCredentialRequest(
        credentialOptions = listOf(GetPasswordOption(isAutoSelectAllowed = false))
    )

    private fun prepararCredencialesEnSegundoPlano() {
        if (android.os.Build.VERSION.SDK_INT < 34) return
        lifecycleScope.launch {
            try {
                val preparada = gestorCredenciales.prepareGetCredential(solicitudCredenciales())
                if (!selectorSolicitado && !isFinishing && !isDestroyed) {
                    consultaPreparada = preparada
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: androidx.credentials.exceptions.NoCredentialException) {
                if (!selectorSolicitado) sinCredencialesPreparadas = true
            } catch (_: Exception) {
                // Si la preparación falla, conservar la consulta interactiva original.
            }
        }
    }

    private fun configurarSelectorCredenciales() {
        val campos = listOf(binding.etCorreo, binding.etContrasena)
        campos.forEach { campo ->
            var gestoSelector = false
            campo.showSoftInputOnFocus = true
            campo.setOnTouchListener { _, event ->
                if (event.actionMasked == MotionEvent.ACTION_DOWN) {
                    gestoSelector = false
                    campoTecladoPendiente = null
                }
                if (event.actionMasked == MotionEvent.ACTION_DOWN &&
                    !selectorSolicitado && !consultandoCredenciales &&
                    binding.etCorreo.text.isEmpty() && binding.etContrasena.text.isEmpty() &&
                    binding.btnEntrar.isEnabled
                ) {
                    if (sinCredencialesPreparadas) {
                        selectorSolicitado = true
                        false
                    } else {
                        gestoSelector = true
                        consultarCredencialesGuardadas(campo)
                        true
                    }
                } else if (gestoSelector) {
                    if (event.actionMasked == MotionEvent.ACTION_UP ||
                        event.actionMasked == MotionEvent.ACTION_CANCEL) gestoSelector = false
                    true
                } else consultandoCredenciales
            }
            campo.setOnClickListener {
                if (!selectorSolicitado) {
                    consultarCredencialesGuardadas(campo)
                } else if (!consultandoCredenciales) {
                    campo.requestFocus()
                    campo.post {
                        if (campo.hasFocus() && !isFinishing && !isDestroyed) {
                            val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                            imm.showSoftInput(campo, InputMethodManager.SHOW_IMPLICIT)
                        }
                    }
                }
            }
        }
    }

    private fun consultarCredencialesGuardadas(campo: View) {
        if (consultandoCredenciales || selectorSolicitado || isFinishing || isDestroyed ||
            !binding.btnEntrar.isEnabled || binding.etCorreo.text.isNotEmpty() ||
            binding.etContrasena.text.isNotEmpty()) return
        selectorSolicitado = true
        if (sinCredencialesPreparadas) {
            abrirTecladoManual(campo)
            return
        }
        binding.etCorreo.showSoftInputOnFocus = true
        binding.etContrasena.showSoftInputOnFocus = true
        consultandoCredenciales = true
        val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
        imm.hideSoftInputFromWindow(campo.windowToken, 0)
        lifecycleScope.launch {
            try {
                val preparada = consultaPreparada
                consultaPreparada = null
                val handle = preparada?.pendingGetCredentialHandle
                val resultado = if (android.os.Build.VERSION.SDK_INT >= 34 && handle != null) {
                    gestorCredenciales.getCredential(
                        context = this@LoginActivity,
                        pendingGetCredentialHandle = handle
                    )
                } else {
                    gestorCredenciales.getCredential(
                        context = this@LoginActivity,
                        request = solicitudCredenciales()
                    )
                }
                val credencial = resultado.credential as? PasswordCredential
                if (credencial == null) {
                    abrirTecladoManual(campo)
                    return@launch
                }
                if (isFinishing || isDestroyed) return@launch
                credencialSeleccionada = credencial
                binding.etCorreo.setText(credencial.id)
                binding.etContrasena.setText(credencial.password)
                binding.root.requestFocus()
                // La consulta terminó: permitir que hacerLogin ejecute la autenticación.
                consultandoCredenciales = false
                hacerLogin()
            } catch (e: GetCredentialException) {
                // Sin cuentas o proveedor no disponible: continuar con el mismo toque.
                if (e is androidx.credentials.exceptions.GetCredentialCancellationException) {
                    if (!isFinishing && !isDestroyed) binding.root.requestFocus()
                } else {
                    abrirTecladoManual(campo)
                }
            } finally {
                consultandoCredenciales = false
            }
        }
    }

    private fun abrirTecladoManual(campo: View) {
        if (isFinishing || isDestroyed) return
        campoTecladoPendiente = campo
        intentoTeclado = 0
        mostrarTecladoPendiente()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) mostrarTecladoPendiente()
    }

    private fun mostrarTecladoPendiente() {
        val campo = campoTecladoPendiente ?: return
        if (isFinishing || isDestroyed || !hasWindowFocus()) return
        campo.postDelayed({
            if (campoTecladoPendiente === campo && !isFinishing && !isDestroyed &&
                hasWindowFocus() && !consultandoCredenciales && binding.btnEntrar.isEnabled) {
                campo.requestFocus()
                val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                imm.showSoftInput(campo, InputMethodManager.SHOW_IMPLICIT)
                ViewCompat.getWindowInsetsController(campo)?.show(WindowInsetsCompat.Type.ime())
                intentoTeclado++
                campo.postDelayed({
                    if (campoTecladoPendiente === campo) {
                        val visible = ViewCompat.getRootWindowInsets(campo)
                            ?.isVisible(WindowInsetsCompat.Type.ime()) == true
                        if (visible || intentoTeclado >= 4 || !campo.hasFocus()) {
                            campoTecladoPendiente = null
                        } else {
                            mostrarTecladoPendiente()
                        }
                    }
                }, 200L)
            }
        }, 100L)
    }

    private suspend fun ofrecerGuardarCredencial(usuario: String, clave: String) {
        val anterior = credencialSeleccionada
        if (anterior?.id == usuario && anterior.password == clave) return
        try {
            gestorCredenciales.createCredential(
                context = this@LoginActivity,
                request = CreatePasswordRequest(id = usuario, password = clave)
            )
        } catch (e: CreateCredentialException) {
            // Guardar es opcional y no debe impedir el acceso.
        }
    }

    private fun configurarVideoLogin() {
        binding.videoHeroLogin.surfaceTextureListener =
            object : TextureView.SurfaceTextureListener {
                override fun onSurfaceTextureAvailable(
                    surface: SurfaceTexture,
                    width: Int,
                    height: Int
                ) {
                    iniciarVideoLogin(surface)
                }

                override fun onSurfaceTextureSizeChanged(
                    surface: SurfaceTexture,
                    width: Int,
                    height: Int
                ) {
                    ajustarVideoLogin()
                }

                override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
                    liberarVideoLogin()
                    return true
                }

                override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit
            }
    }

    override fun onResume() {
        super.onResume()
        videoActivo = true
        if (::binding.isInitialized && binding.videoHeroLogin.surfaceTextureListener != null) {
            binding.videoHeroLogin.surfaceTexture?.let { iniciarVideoLogin(it) }
        }
    }

    override fun onPause() {
        videoActivo = false
        liberarVideoLogin()
        super.onPause()
    }

    private fun iniciarVideoLogin(texture: SurfaceTexture) {
        if (!videoActivo || isFinishing || isDestroyed || videoPlayer != null) return
        try {
            val surface = Surface(texture)
            videoSurface = surface
            val player = MediaPlayer()
            videoPlayer = player
            player.setSurface(surface)
            resources.openRawResourceFd(R.raw.login_video_avisens).use { fd ->
                player.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length)
            }
            player.isLooping = true
            player.setVolume(0f, 0f)
            player.setOnVideoSizeChangedListener { mp, width, height ->
                if (videoPlayer === mp) {
                    videoAncho = width
                    videoAlto = height
                    ajustarVideoLogin()
                }
            }
            player.setOnPreparedListener { mp ->
                if (videoPlayer === mp && videoActivo) {
                    videoAncho = mp.videoWidth
                    videoAlto = mp.videoHeight
                    ajustarVideoLogin()
                    try {
                        mp.start()
                    } catch (e: Exception) {
                        Log.w("AvisensLogin", "No se pudo iniciar el video", e)
                        liberarVideoLogin()
                    }
                }
            }
            player.setOnInfoListener { mp, what, _ ->
                if (videoPlayer === mp && what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START) {
                    binding.imgHeroIlustracion.alpha = 0f
                    binding.videoHeroLogin.alpha = 0.60f
                    true
                } else false
            }
            player.setOnErrorListener { mp, what, extra ->
                Log.w("AvisensLogin", "Error de video: $what / $extra")
                if (videoPlayer === mp) liberarVideoLogin()
                true
            }
            player.prepareAsync()
        } catch (e: Exception) {
            Log.w("AvisensLogin", "No se pudo preparar el video", e)
            liberarVideoLogin()
        }
    }

    private fun ajustarVideoLogin() {
        val view = binding.videoHeroLogin
        if (view.width <= 0 || view.height <= 0 || videoAncho <= 0 || videoAlto <= 0) return
        val relacionVideo = videoAncho.toFloat() / videoAlto
        val relacionVista = view.width.toFloat() / view.height
        val sx = maxOf(1f, relacionVideo / relacionVista)
        val sy = maxOf(1f, relacionVista / relacionVideo)
        view.setTransform(Matrix().apply {
            setScale(sx, sy, view.width / 2f, view.height / 2f)
        })
    }

    private fun liberarVideoLogin() {
        val player = videoPlayer
        videoPlayer = null
        try {
            player?.release()
        } catch (e: Exception) {
            Log.w("AvisensLogin", "No se pudo liberar el video", e)
        }
        videoSurface?.release()
        videoSurface = null
        if (::binding.isInitialized) {
            binding.videoHeroLogin.alpha = 0f
            binding.imgHeroIlustracion.alpha = 0.60f
        }
    }

    // Animación de entrada escalonada, sin mover la tarjeta del login.
    private fun animarEntradaLogin() {
        val grupos = listOf(
            listOf(binding.imgLogo),
            listOf(binding.txtNombreApp),
            listOf(binding.txtHeroTitulo),
            listOf(binding.txtIniciarSesion),
            listOf(binding.txtSubtitulo),
            listOf(binding.txtCorreo, binding.etCorreo, binding.iconCorreo),
            listOf(
                binding.txtContrasena, binding.etContrasena,
                binding.iconContrasena, binding.btnTogglePassword
            ),
            listOf(binding.txtRecuperar),
            listOf(binding.btnEntrar)
        )

        grupos.forEachIndexed { indice, vistas ->
            vistas.forEach { vista ->
                vista.alpha = 0f
                // Encabezado: entrada de izquierda a derecha.
                // Formulario: entrada de arriba hacia abajo.
                val esEncabezado = indice < 3
                vista.translationX = if (esEncabezado) -dp(48).toFloat() else 0f
                vista.translationY = if (esEncabezado) 0f else -dp(14).toFloat()
                vista.animate()
                    .alpha(1f)
                    .translationX(0f)
                    .translationY(0f)
                    .setStartDelay(if (esEncabezado) indice * 220L else 660L + (indice - 3) * 120L)
                    .setDuration(if (esEncabezado) 900L else 400L)
                    .setInterpolator(DecelerateInterpolator())
                    .start()
            }
        }
    }

    // =========================================================
    // DESPLAZAMIENTO AUTOMÁTICO DEL LOGIN
    // =========================================================

    private fun configurarDesplazamientoTeclado() {
        val root = binding.root
        val scroll = binding.loginScroll
        val logo = binding.imgLogo
        val titulo = binding.txtHeroTitulo
        val tarjeta = binding.cardLogin
        val bienvenida = binding.txtIniciarSesion
        val subtitulo = binding.txtSubtitulo
        val usuario = binding.txtCorreo
        val clave = binding.txtContrasena
        val vistas = listOf(logo, titulo, tarjeta, bienvenida, subtitulo, usuario, clave)
        val margenes =
            vistas.map { (it.layoutParams as android.view.ViewGroup.MarginLayoutParams).topMargin }
        val padding = tarjeta.paddingTop
        val paddingBottom = tarjeta.paddingBottom

        fun ajustar() {
            if (!ViewCompat.isAttachedToWindow(root)) return
            val rect = Rect()
            root.getWindowVisibleDisplayFrame(rect)
            val posicion = IntArray(2)
            root.getLocationOnScreen(posicion)
            val insets = ViewCompat.getRootWindowInsets(root)
            val ime = insets?.isVisible(WindowInsetsCompat.Type.ime()) == true
            val altura = rect.height()
            if (altura <= 0) return
            if (!ime && altura > alturaNormalVentana) alturaNormalVentana = altura
            val abierto = ime || alturaNormalVentana - altura > dp(150)
            val cambio = abierto != tecladoVisible
            tecladoVisible = abierto
            val altoScroll = if (abierto) {
                (rect.bottom - posicion[1]).coerceIn(1, root.height.coerceAtLeast(1))
            } else android.view.ViewGroup.LayoutParams.MATCH_PARENT
            if (scroll.layoutParams.height != altoScroll) {
                scroll.layoutParams = scroll.layoutParams.apply { height = altoScroll }
            }
            val margenSeguro = maxOf(dp(8), rect.top - posicion[1] + dp(8))
            if (!cambio && (!abierto || (logo.layoutParams as android.view.ViewGroup.MarginLayoutParams).topMargin == margenSeguro)) return
            val compactos = listOf(8, 10, 12, 8, 8, 12, 12)
            vistas.forEachIndexed { i, vista ->
                val params = vista.layoutParams as android.view.ViewGroup.MarginLayoutParams
                params.topMargin = if (abierto) {
                    if (i == 0) margenSeguro else dp(compactos[i])
                } else margenes[i]
                vista.layoutParams = params
            }
            tarjeta.setPadding(
                tarjeta.paddingLeft, if (abierto) dp(14) else padding,
                tarjeta.paddingRight, if (abierto) dp(14) else paddingBottom
            )
            val restricciones =
                tarjeta.layoutParams as androidx.constraintlayout.widget.ConstraintLayout.LayoutParams
            restricciones.verticalBias = if (abierto) 0.75f else 0.5f
            tarjeta.layoutParams = restricciones
            scroll.post { if (!tecladoVisible) scroll.smoothScrollTo(0, 0) }
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            root.post { ajustar() }
            insets
        }
        listenerTeclado = ViewTreeObserver.OnGlobalLayoutListener { ajustar() }
        listenerTeclado?.let { root.viewTreeObserver.addOnGlobalLayoutListener(it) }
        ViewCompat.requestApplyInsets(root)
    }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        if (::binding.isInitialized && event.actionMasked == MotionEvent.ACTION_UP) {
            val foco = currentFocus
            if (foco === binding.etCorreo || foco === binding.etContrasena) {
                fun dentro(vista: View): Boolean {
                    val rect = Rect()
                    return vista.getGlobalVisibleRect(rect) &&
                            rect.contains(event.rawX.toInt(), event.rawY.toInt())
                }
                if (!dentro(binding.etCorreo) && !dentro(binding.etContrasena) &&
                    !dentro(binding.btnTogglePassword)
                ) {
                    campoTecladoPendiente = null
                    val resultado = super.dispatchTouchEvent(event)
                    val imm = getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
                    foco?.let { imm.hideSoftInputFromWindow(it.windowToken, 0); it.clearFocus() }
                    binding.root.requestFocus()
                    selectorSolicitado = false
                    return resultado
                }
            }
        }
        return super.dispatchTouchEvent(event)
    }

    private fun dp(valor: Int): Int {
        return (valor * resources.displayMetrics.density).toInt()
    }

    // =========================================================
    // LIMPIEZA DE LISTENERS
    // =========================================================

    override fun onDestroy() {
        videoActivo = false
        liberarVideoLogin()
        if (::binding.isInitialized) binding.videoHeroLogin.surfaceTextureListener = null

        if (::binding.isInitialized) {

            listenerTeclado?.let { listener ->

                val observer = binding.root.viewTreeObserver

                if (observer.isAlive) {
                    observer.removeOnGlobalLayoutListener(listener)
                }
            }

            ViewCompat.setOnApplyWindowInsetsListener(
                binding.root,
                null
            )
        }

        listenerTeclado = null

        super.onDestroy()
    }

    // =========================================================
    // MOSTRAR / OCULTAR CONTRASEÑA
    // =========================================================

    private fun configurarPassword() {

        binding.btnTogglePassword.setOnClickListener {

            passwordVisible = !passwordVisible

            if (passwordVisible) {

                binding.etContrasena.transformationMethod =
                    HideReturnsTransformationMethod.getInstance()

                binding.btnTogglePassword.setImageResource(
                    R.drawable.ic_eye
                )

            } else {

                binding.etContrasena.transformationMethod =
                    PasswordTransformationMethod.getInstance()

                binding.btnTogglePassword.setImageResource(
                    R.drawable.ic_eye_off
                )
            }

            binding.etContrasena.setSelection(
                binding.etContrasena.text.length
            )
        }
    }

    // =========================================================
    // SESIÓN GUARDADA
    // =========================================================

    private fun abrirSesionGuardada() {

        startActivity(
            Intent(
                this,
                MainActivity::class.java
            ).apply {
                com.project.avisensandroid.controller.PushAvisens.copiarAviso(
                    this@LoginActivity.intent,
                    this
                )
            }
        )

        finish()
    }

    // =========================================================
    // INICIO DE SESIÓN
    // =========================================================

    private fun hacerLogin() {
        campoTecladoPendiente = null

        if (!binding.btnEntrar.isEnabled || consultandoCredenciales) return

        if (!OfflineCache.hayInternet(this)) {

            if (
                UserSession.isLoggedIn(this) &&
                rolMovilPermitido()
            ) {

                abrirSesionGuardada()

            } else {

                binding.txtError.text =
                    "Sin conexión a internet. Inténtalo de nuevo."
                binding.btnEntrar.text = "Intentar de nuevo"
            }

            return
        }

        val username = binding.etCorreo.text
            .toString()
            .trim()

        val password = binding.etContrasena.text
            .toString()
            .trim()

        binding.txtError.text = ""

        // Validaciones locales.
        if (username.isEmpty()) {

            binding.txtError.text =
                "Ingresa tu nombre de usuario"

            return
        }

        if (password.isEmpty()) {

            binding.txtError.text =
                "Ingresa tu contraseña"

            return
        }

        val boton = binding.btnEntrar
        val progreso = binding.progressLogin
        val inicio = boton.paddingStart
        val arriba = boton.paddingTop
        val fin = boton.paddingEnd
        val abajo = boton.paddingBottom
        val anchoIcono = progreso.layoutParams.width.takeIf { it > 0 } ?: dp(22)
        val separacion = dp(8)
        val direccion = if (boton.layoutDirection == View.LAYOUT_DIRECTION_RTL) -1f else 1f
        var textoFinal = "Entrar a mi granja"

        boton.text = "Cargando..."
        // Centrar el conjunto del indicador y el texto dentro del botón.
        boton.setPaddingRelative(inicio + anchoIcono + separacion, arriba, fin, abajo)
        val anchoTexto = boton.paint.measureText(boton.text.toString())
        progreso.translationX = direccion * ((inicio - fin) / 2f - (anchoTexto + separacion) / 2f)
        progreso.visibility = View.VISIBLE
        boton.isEnabled = false

        lifecycleScope.launch {

            try {

                val response = RetrofitClient.api.login(
                    LoginRequest(
                        username = username,
                        password = password
                    )
                )

                if (response.isSuccessful) {

                    when (
                        val resultado = ResultadoLogin.desde(
                            response.body()
                        )
                    ) {

                        is ResultadoLogin.SesionIniciada -> {
                            if (resultado.rol == UserRole.ADMINISTRADOR) {
                                RetrofitClient.cerrarSesionRemota(resultado.refreshToken)
                                binding.txtError.text = MENSAJE_ADMIN
                                return@launch
                            }

                            guardarSesion(
                                token = resultado.accessToken,
                                refreshToken = resultado.refreshToken,
                                usuarioId = resultado.usuarioId,
                                nombre = resultado.nombre,
                                email = resultado.email,
                                rol = resultado.rol
                            )

                            SesionExpirada.reiniciar()
                            ofrecerGuardarCredencial(username, password)

                            startActivity(
                                Intent(
                                    this@LoginActivity,
                                    MainActivity::class.java
                                )
                            )

                            finish()
                        }

                        ResultadoLogin.CambioPasswordRequerido -> {

                            val token = response.body()?.cambio_password_token
                            if (token.isNullOrBlank()) {
                                binding.txtError.text =
                                    "No se recibió el permiso de cambio de contraseña."
                            } else {
                                binding.etContrasena.text?.clear()
                                startActivity(
                                    Intent(
                                        this@LoginActivity,
                                        RecuperacionActivity::class.java
                                    ).apply {
                                        putExtra("cambio_token", token)
                                    })
                            }
                        }

                        is ResultadoLogin.RolNoValido -> {

                            binding.txtError.text =
                                "El usuario no tiene un rol válido: " +
                                        "${resultado.rol ?: "sin rol"}"
                        }

                        ResultadoLogin.RespuestaIncompleta -> {

                            binding.txtError.text =
                                "El servidor devolvió una respuesta incompleta. " +
                                        "Inténtalo de nuevo."
                        }
                    }

                } else {

                    val detalle = RegistroHttp.mensajeDeError(
                        response.errorBody()?.string()
                    )

                    binding.txtError.text = when (
                        response.code()
                    ) {

                        400 -> detalle
                            ?: "Revisa el nombre de usuario y la contraseña"

                        401 ->
                            "Usuario o contraseña incorrectos."

                        403 -> {
                            if (
                                detalle?.contains(
                                    "bloqueada temporalmente",
                                    ignoreCase = true
                                ) == true
                            ) {
                                "Cuenta bloqueada por seguridad, intenta de nuevo en 15 minutos."
                            } else {
                                detalle ?: "Acceso denegado."
                            }
                        }

                        409 -> detalle
                            ?: "No se pudo iniciar sesión. Inténtalo de nuevo."

                        429 ->
                            "Demasiados intentos. Espera un minuto."

                        else ->
                            "Error del servidor: ${response.code()}"
                    }
                }

            } catch (cancelacion: CancellationException) {

                throw cancelacion

            } catch (e: IOException) {

                textoFinal = "Intentar de nuevo"
                binding.txtError.text =
                    "Sin conexión a internet. Inténtalo de nuevo."

            } catch (e: Exception) {

                binding.txtError.text =
                    "No se pudo procesar la respuesta del servidor."

            } finally {

                // Si el login termina con éxito, finish() ya fue llamado.
                // Mantener el indicador durante la transición a MainActivity.
                if (!isFinishing && !isDestroyed) {
                    progreso.visibility = View.GONE
                    progreso.translationX = 0f
                    boton.setPaddingRelative(inicio, arriba, fin, abajo)
                    boton.text = textoFinal
                    boton.isEnabled = true
                }
            }
        }
    }

    // =========================================================
    // GUARDAR SESIÓN
    // =========================================================

    private fun guardarSesion(
        token: String,
        refreshToken: String,
        usuarioId: Int,
        nombre: String,
        email: String?,
        rol: UserRole
    ) {

        UserSession.save(
            context = this,
            token = token,
            refreshToken = refreshToken,
            userId = usuarioId,
            name = nombre,
            email = email,
            role = rol
        )
    }
}