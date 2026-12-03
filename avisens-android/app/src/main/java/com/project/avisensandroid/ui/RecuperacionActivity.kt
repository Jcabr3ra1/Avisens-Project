package com.project.avisensandroid.ui

import android.os.Bundle
import android.text.InputFilter
import android.text.InputType
import android.view.View
import android.view.animation.DecelerateInterpolator
import androidx.appcompat.app.AlertDialog
import androidx.core.widget.doAfterTextChanged
import androidx.lifecycle.lifecycleScope
import com.google.gson.JsonObject
import com.project.avisensandroid.R
import com.project.avisensandroid.controller.OfflineCache
import com.project.avisensandroid.controller.RegistroHttp
import com.project.avisensandroid.controller.RetrofitClient
import com.project.avisensandroid.databinding.Au02RecuperarContrasenaBinding
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.io.IOException

class RecuperacionActivity : AperturaReanudableActivity() {

    private lateinit var binding: Au02RecuperarContrasenaBinding
    private var cambioToken: String? = null
    private var enviando = false
    private var completado = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        RetrofitClient.inicializar(applicationContext)

        binding = Au02RecuperarContrasenaBinding.inflate(layoutInflater)
        setContentView(binding.root)

        cambioToken = intent.getStringExtra("cambio_token")

        if (cambioToken != null) {
            configurarCambio()
        } else {
            binding.edtUsuario.setText(
                intent.getStringExtra("username").orEmpty()
            )
        }

        configurarValidaciones()

        binding.txtVolver.setOnClickListener {
            if (!enviando) finish()
        }

        binding.btnEnviarSolicitud.setOnClickListener {
            enviar()
        }

        if (savedInstanceState == null) {
            animarEntrada()
        }
    }

    private fun configurarValidaciones() {
        binding.edtUsuario.doAfterTextChanged {
            binding.txtErrorUsuario.text = ""
            binding.txtErrorUsuario.visibility = View.GONE
            limpiarErrorGeneral()
        }

        binding.edtMotivo.doAfterTextChanged {
            binding.txtErrorMotivo.text = ""
            binding.txtErrorMotivo.visibility = View.GONE
            limpiarErrorGeneral()
        }
    }

    private fun limpiarErrorGeneral() {
        binding.txtError.text = ""
        binding.txtError.visibility = View.GONE
    }

    private fun mostrarErrorUsuario(mensaje: String) {
        binding.txtErrorUsuario.text = mensaje
        binding.txtErrorUsuario.visibility = View.VISIBLE
    }

    private fun mostrarErrorMotivo(mensaje: String) {
        binding.txtErrorMotivo.text = mensaje
        binding.txtErrorMotivo.visibility = View.VISIBLE
    }

    private fun mostrarErrorGeneral(mensaje: String) {
        binding.txtError.text = mensaje
        binding.txtError.visibility = View.VISIBLE
    }

    private fun limpiarErrores() {
        binding.txtErrorUsuario.text = ""
        binding.txtErrorUsuario.visibility = View.GONE

        binding.txtErrorMotivo.text = ""
        binding.txtErrorMotivo.visibility = View.GONE

        limpiarErrorGeneral()
    }

    private fun animarEntrada() {
        val grupos = listOf(
            listOf(binding.imgRecuperacion),
            listOf(binding.txtTitulo),
            listOf(binding.txtDescripcion),
            listOf(binding.txtCampoUno, binding.edtUsuario),
            listOf(binding.txtCampoDos, binding.edtMotivo),
            listOf(binding.btnEnviarSolicitud),
            listOf(binding.txtVolver)
        )

        val densidad = resources.displayMetrics.density

        grupos.forEachIndexed { indice, vistas ->

            vistas.forEach { vista ->

                vista.alpha = 0f

                val encabezado = indice < 3

                vista.translationX =
                    if (encabezado) -48f * densidad else 0f

                vista.translationY =
                    if (encabezado) 0f else -14f * densidad

                vista.animate()
                    .alpha(1f)
                    .translationX(0f)
                    .translationY(0f)
                    .setStartDelay(
                        if (encabezado) {
                            indice * 220L
                        } else {
                            660L + (indice - 3) * 120L
                        }
                    )
                    .setDuration(
                        if (encabezado) 900L else 400L
                    )
                    .setInterpolator(DecelerateInterpolator())
                    .start()
            }
        }
    }

    private fun configurarCambio() {

        binding.txtTitulo.text = "Nueva contraseña"

        binding.txtDescripcion.text =
            "Tu contraseña es temporal. Debes reemplazarla para iniciar sesión."

        binding.txtCampoUno.text = "Nueva contraseña"
        binding.txtCampoDos.text = "Confirmar contraseña"

        listOf(
            binding.edtUsuario,
            binding.edtMotivo
        ).forEach { campo ->

            campo.inputType =
                InputType.TYPE_CLASS_TEXT or
                        InputType.TYPE_TEXT_VARIATION_PASSWORD

            campo.filters = arrayOf(
                InputFilter.LengthFilter(72)
            )

            campo.setSingleLine(true)

            campo.gravity =
                android.view.Gravity.CENTER_VERTICAL or
                        android.view.Gravity.START
        }

        binding.edtMotivo.layoutParams =
            binding.edtMotivo.layoutParams.apply {
                height = (
                        52 * resources.displayMetrics.density
                        ).toInt()
            }

        binding.edtUsuario.hint = "Mínimo 8 caracteres"
        binding.edtMotivo.hint = "Repite la contraseña"

        binding.btnEnviarSolicitud.text = "Guardar contraseña"
    }

    private fun configurarCarga(cargando: Boolean) {

        enviando = cargando

        binding.btnEnviarSolicitud.isEnabled =
            !cargando && !completado

        binding.txtVolver.isEnabled = !cargando

        binding.edtUsuario.isEnabled = !cargando
        binding.edtMotivo.isEnabled = !cargando

        binding.progreso.visibility =
            if (cargando) View.VISIBLE else View.GONE

        binding.btnEnviarSolicitud.text =
            if (cargando) {

                if (cambioToken == null) {
                    "Enviando solicitud..."
                } else {
                    "Guardando contraseña..."
                }

            } else {

                if (cambioToken == null) {
                    "Enviar solicitud"
                } else {
                    "Guardar contraseña"
                }
            }
    }

    private fun mostrarConfirmacion(esSolicitud: Boolean) {

        val vista = layoutInflater.inflate(
            R.layout.dialog_recuperacion_exitosa,
            null
        )

        val titulo = vista.findViewById<android.widget.TextView>(
            R.id.txtConfirmacionTitulo
        )

        val mensaje = vista.findViewById<android.widget.TextView>(
            R.id.txtConfirmacionMensaje
        )

        if (esSolicitud) {

            titulo.text = "Solicitud recibida"

            mensaje.text =
                "Si la cuenta existe, tu solicitud será revisada por un administrador o por el propietario correspondiente."

        } else {

            titulo.text = "¡Contraseña actualizada!"

            mensaje.text =
                "Inicia sesión nuevamente con tu nueva contraseña."
        }

        val dialogo = AlertDialog.Builder(this)
            .setView(vista)
            .setCancelable(false)
            .create()

        vista.findViewById<View>(
            R.id.btnConfirmacionInicio
        ).setOnClickListener {

            dialogo.dismiss()
            finish()
        }

        dialogo.show()

        dialogo.window?.setBackgroundDrawableResource(
            android.R.color.transparent
        )

        val densidad = resources.displayMetrics.density

        dialogo.window?.setLayout(
            (
                    resources.displayMetrics.widthPixels -
                            40 * densidad
                    ).toInt().coerceAtMost(
                    (360 * densidad).toInt()
                ),
            android.view.ViewGroup.LayoutParams.WRAP_CONTENT
        )

        vista.alpha = 0f
        vista.translationY = 24 * densidad
        vista.scaleX = 0.96f
        vista.scaleY = 0.96f

        vista.animate()
            .alpha(1f)
            .translationY(0f)
            .scaleX(1f)
            .scaleY(1f)
            .setDuration(350L)
            .setInterpolator(DecelerateInterpolator())
            .start()
    }

    private fun validarSolicitud(
        usuario: String,
        motivo: String
    ): Boolean {

        var valido = true

        if (usuario.isBlank()) {

            mostrarErrorUsuario(
                "Ingresa tu nombre de usuario"
            )

            valido = false

        } else if (usuario.length !in 3..30) {

            mostrarErrorUsuario(
                "El usuario debe tener entre 3 y 30 caracteres"
            )

            valido = false
        }

        if (motivo.length > 500) {

            mostrarErrorMotivo(
                "El motivo no puede superar los 500 caracteres"
            )

            valido = false
        }

        return valido
    }

    private fun validarPassword(
        password: String,
        confirmacion: String
    ): Boolean {

        var valido = true

        if (password.isBlank()) {

            mostrarErrorUsuario(
                "Ingresa una nueva contraseña"
            )

            valido = false

        } else if (password.length !in 8..72) {

            mostrarErrorUsuario(
                "La contraseña debe tener entre 8 y 72 caracteres"
            )

            valido = false

        } else if (
            password.toByteArray(Charsets.UTF_8).size > 72
        ) {

            mostrarErrorUsuario(
                "La contraseña supera el máximo de 72 bytes"
            )

            valido = false
        }

        if (confirmacion.isEmpty()) {

            mostrarErrorMotivo(
                "Confirma tu nueva contraseña"
            )

            valido = false

        } else if (password != confirmacion) {

            mostrarErrorMotivo(
                "Las contraseñas no coinciden"
            )

            valido = false
        }

        return valido
    }

    private fun enviar() {

        if (enviando || completado) return

        limpiarErrores()

        val token = cambioToken

        val primero =
            binding.edtUsuario.text.toString()

        val segundo =
            binding.edtMotivo.text.toString()

        val datos = JsonObject()

        if (token == null) {

            val usuario = primero.trim()
            val motivo = segundo.trim()

            if (!validarSolicitud(usuario, motivo)) {
                return
            }

            datos.addProperty(
                "username",
                usuario
            )

            // El motivo es opcional según el backend.
            if (motivo.isNotEmpty()) {

                datos.addProperty(
                    "motivo",
                    motivo
                )
            }

        } else {

            if (!validarPassword(primero, segundo)) {
                return
            }

            datos.addProperty(
                "nueva_password",
                primero
            )
        }

        if (!OfflineCache.hayInternet(this)) {

            mostrarErrorGeneral(
                "Sin conexión. Revisa tu Wi-Fi o datos móviles e inténtalo de nuevo."
            )

            return
        }

        val teclado = getSystemService(
            android.content.Context.INPUT_METHOD_SERVICE
        ) as android.view.inputmethod.InputMethodManager

        teclado.hideSoftInputFromWindow(
            binding.root.windowToken,
            0
        )

        configurarCarga(true)

        lifecycleScope.launch {

            try {

                val respuesta = if (token == null) {

                    RetrofitClient.api.solicitarRecuperacion(
                        datos
                    )

                } else {

                    RetrofitClient.api.cambiarPasswordTemporal(
                        "Bearer $token",
                        datos
                    )
                }

                if (respuesta.isSuccessful) {

                    completado = true

                    binding.edtUsuario.text?.clear()
                    binding.edtMotivo.text?.clear()

                    cambioToken = null

                    intent.removeExtra("cambio_token")

                    mostrarConfirmacion(
                        esSolicitud = token == null
                    )

                } else {

                    val detalle = RegistroHttp.mensajeDeError(
                        respuesta.errorBody()?.string()
                    )

                    when (respuesta.code()) {

                        400 -> {

                            val mensaje =
                                detalle ?: "Revisa los datos ingresados."

                            val mensajeNormalizado =
                                mensaje.lowercase()

                            when {

                                token == null &&
                                        (
                                                mensajeNormalizado.contains("usuario") ||
                                                        mensajeNormalizado.contains("username")
                                                ) -> {

                                    mostrarErrorUsuario(mensaje)
                                }

                                token == null &&
                                        mensajeNormalizado.contains("motivo") -> {

                                    mostrarErrorMotivo(mensaje)
                                }

                                token != null &&
                                        (
                                                mensajeNormalizado.contains("contraseña") ||
                                                        mensajeNormalizado.contains("password")
                                                ) -> {

                                    mostrarErrorUsuario(mensaje)
                                }

                                else -> {

                                    mostrarErrorGeneral(mensaje)
                                }
                            }
                        }

                        401, 403 -> {

                            mostrarErrorGeneral(

                                if (token != null) {

                                    "El permiso de cambio no es válido o venció. Vuelve a iniciar sesión."

                                } else {

                                    "No se pudo enviar la solicitud."
                                }
                            )
                        }

                        429 -> {

                            mostrarErrorGeneral(
                                "Demasiadas solicitudes. Inténtalo nuevamente en 15 minutos."
                            )
                        }

                        in 500..599 -> {

                            mostrarErrorGeneral(
                                "El servicio no está disponible temporalmente. Inténtalo más tarde."
                            )
                        }

                        else -> {

                            mostrarErrorGeneral(
                                "No se pudo completar la operación. Inténtalo de nuevo."
                            )
                        }
                    }
                }

            } catch (e: CancellationException) {

                throw e

            } catch (e: IOException) {

                mostrarErrorGeneral(
                    "No se pudo conectar. Revisa tu conexión e inténtalo de nuevo."
                )

            } catch (e: Exception) {

                mostrarErrorGeneral(
                    "No se pudo completar la operación."
                )

            } finally {

                if (!isFinishing && !isDestroyed) {

                    configurarCarga(false)
                }
            }
        }
    }
}