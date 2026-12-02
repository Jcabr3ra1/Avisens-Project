package com.project.avisensandroid.ui

import android.content.Intent
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.project.avisensandroid.R
import com.project.avisensandroid.controller.PushAvisens
import kotlin.math.min
import kotlin.math.roundToInt

class SplashActivity : AppCompatActivity() {

    companion object {

        private const val TAG = "AvisensSplash"

        private const val TIEMPO_MAXIMO = 4500L

        // Solo se activa cuando el video comienza a reproducirse.
        private var aperturaIniciada = false

        // Compartido con las actividades que Android restaura directamente.
        internal fun yaInicioApertura(): Boolean = aperturaIniciada

        internal fun marcarAperturaIniciada() {
            aperturaIniciada = true
        }
    }

    private val handler = Handler(Looper.getMainLooper())

    private var textureView: TextureView? = null
    private var mediaPlayer: MediaPlayer? = null
    private var videoSurface: Surface? = null

    private var videoWidth = 720
    private var videoHeight = 1920

    private var prepared = false
    private var resumed = false
    private var navigating = false
    private var pendingNavigation = false

    private val fallback = Runnable {

        Log.w(TAG, "Tiempo máximo de apertura alcanzado")

        abrirLogin()
    }

    override fun onCreate(savedInstanceState: Bundle?) {

        // Android gestiona automáticamente la Splash nativa.
        // No utilizar setOnExitAnimationListener.
        installSplashScreen()

        super.onCreate(savedInstanceState)

        Log.d(
            TAG,
            "onCreate - PID: ${android.os.Process.myPid()}"
        )

        // Evitar actividades duplicadas desde el launcher.
        if (
            !isTaskRoot &&
            intent.action == Intent.ACTION_MAIN &&
            intent.hasCategory(Intent.CATEGORY_LAUNCHER)
        ) {

            finish()

            return
        }

        val root = object : FrameLayout(this) {
            override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
                val texture = textureView
                val w = MeasureSpec.getSize(widthMeasureSpec)
                val h = MeasureSpec.getSize(heightMeasureSpec)
                if (texture != null && w > 0 && h > 0) {
                    val escalaOriginal = min(
                        w / 320f,
                        min(h / 420f, 420f * resources.displayMetrics.density / 300f)
                    )
                    val escala = min(
                        min(
                            300f * escalaOriginal / videoWidth,
                            800f * escalaOriginal / videoHeight
                        ),
                        min(w.toFloat() / videoWidth, h.toFloat() / videoHeight)
                    )
                    val params = texture.layoutParams as FrameLayout.LayoutParams
                    params.width = (videoWidth * escala).roundToInt().coerceAtLeast(1)
                    params.height = (videoHeight * escala).roundToInt().coerceAtLeast(1)
                }
                super.onMeasure(widthMeasureSpec, heightMeasureSpec)
            }
        }.apply {

            setBackgroundColor(
                ContextCompat.getColor(
                    context,
                    R.color.adaptive_splash_bg
                )
            )
        }

        // Omitir la animación únicamente si ya comenzó
        // a reproducirse dentro del mismo proceso.
        if (aperturaIniciada) {

            pendingNavigation = true

            setContentView(root)

            Log.d(
                TAG,
                "Animación omitida: ya fue iniciada"
            )

            return
        }

        // No marcar aperturaIniciada aquí.
        // Una recreación antes del video debe permitir reproducirlo.

        val texture = TextureView(this).apply {

            alpha = 0f

            isOpaque = true
        }

        textureView = texture

        root.addView(
            texture,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
                Gravity.CENTER
            )
        )


        texture.surfaceTextureListener =
            object : TextureView.SurfaceTextureListener {

                override fun onSurfaceTextureAvailable(
                    surface: SurfaceTexture,
                    width: Int,
                    height: Int
                ) {

                    Log.d(TAG, "Superficie disponible")

                    prepararVideo(surface)
                }

                override fun onSurfaceTextureSizeChanged(
                    surface: SurfaceTexture,
                    width: Int,
                    height: Int
                ) {

                    // El contenedor ya conserva la proporción durante onMeasure.
                }

                override fun onSurfaceTextureDestroyed(
                    surface: SurfaceTexture
                ): Boolean {

                    liberarReproductor()

                    return true
                }

                override fun onSurfaceTextureUpdated(
                    surface: SurfaceTexture
                ) {

                    // Mostrar el video cuando exista
                    // un fotograma disponible.
                    if (
                        prepared &&
                        resumed &&
                        !navigating &&
                        !pendingNavigation &&
                        texture.alpha == 0f
                    ) {

                        val proporcionCorrecta = texture.width > 0 && texture.height > 0 &&
                                kotlin.math.abs(
                                    texture.width.toFloat() / texture.height -
                                            videoWidth.toFloat() / videoHeight
                                ) < 0.005f
                        if (proporcionCorrecta) texture.alpha = 1f
                    }
                }
            }

        setContentView(root)

        handler.postDelayed(
            fallback,
            TIEMPO_MAXIMO
        )
    }

    private fun actualizarDimensionesVideo(width: Int, height: Int) {
        if (width <= 0 || height <= 0) return
        if (videoWidth == width && videoHeight == height) return
        videoWidth = width
        videoHeight = height
        textureView?.alpha = 0f
        textureView?.requestLayout()
    }

    private fun prepararVideo(
        surfaceTexture: SurfaceTexture
    ) {

        if (
            navigating ||
            pendingNavigation ||
            isFinishing ||
            isDestroyed
        ) {

            return
        }

        liberarReproductor()

        textureView?.alpha = 0f

        try {

            val surface = Surface(surfaceTexture)

            videoSurface = surface

            val player = MediaPlayer()

            mediaPlayer = player

            player.setSurface(surface)

            // Video HD almacenado localmente.
            resources.openRawResourceFd(
                R.raw.avisens_splash_hd
            ).use { descriptor ->

                player.setDataSource(
                    descriptor.fileDescriptor,
                    descriptor.startOffset,
                    descriptor.length
                )
            }

            player.isLooping = false

            player.setVolume(0f, 0f)

            player.setOnVideoSizeChangedListener { currentPlayer, width, height ->
                if (mediaPlayer === currentPlayer && width > 0 && height > 0) {
                    actualizarDimensionesVideo(width, height)
                }
            }

            player.setOnPreparedListener {

                if (
                    mediaPlayer !== it ||
                    navigating ||
                    pendingNavigation ||
                    isFinishing ||
                    isDestroyed
                ) {

                    return@setOnPreparedListener
                }

                if (it.videoWidth > 0 && it.videoHeight > 0) {
                    actualizarDimensionesVideo(it.videoWidth, it.videoHeight)
                }
                prepared = true

                Log.d(TAG, "Video preparado")

                iniciarVideo()
            }

            player.setOnInfoListener { currentPlayer, what, _ ->

                if (
                    mediaPlayer === currentPlayer &&
                    !navigating &&
                    !pendingNavigation &&
                    resumed &&
                    what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START
                ) {

                    // La visibilidad se controla únicamente en onSurfaceTextureUpdated.

                    Log.d(
                        TAG,
                        "Primer fotograma disponible"
                    )

                    true

                } else {

                    false
                }
            }

            player.setOnCompletionListener {

                if (mediaPlayer === it) {

                    Log.d(
                        TAG,
                        "Animación finalizada"
                    )

                    abrirLogin()
                }
            }

            player.setOnErrorListener { currentPlayer, what, extra ->

                if (mediaPlayer === currentPlayer) {

                    Log.e(
                        TAG,
                        "Error de reproducción: $what, $extra"
                    )

                    abrirLogin()
                }

                true
            }

            player.prepareAsync()

        } catch (exception: Exception) {

            Log.e(
                TAG,
                "Error preparando el video",
                exception
            )

            liberarReproductor()

            abrirLogin()
        }
    }

    private fun iniciarVideo() {

        if (
            !prepared ||
            !resumed ||
            !hasWindowFocus() ||
            navigating ||
            pendingNavigation ||
            isFinishing ||
            isDestroyed
        ) {

            return
        }

        try {

            val player = mediaPlayer ?: return

            if (!player.isPlaying) {

                player.start()

                // Marcar la animación únicamente después
                // de iniciar correctamente la reproducción.
                aperturaIniciada = true

                Log.d(
                    TAG,
                    "Reproducción iniciada"
                )
            }

        } catch (exception: Exception) {

            Log.e(
                TAG,
                "Error iniciando la reproducción",
                exception
            )

            abrirLogin()
        }
    }

    override fun onWindowFocusChanged(
        hasFocus: Boolean
    ) {

        super.onWindowFocusChanged(hasFocus)

        if (hasFocus && resumed) {

            if (pendingNavigation) {

                abrirLogin()

            } else {

                iniciarVideo()
            }
        }
    }

    override fun onResume() {

        super.onResume()

        resumed = true

        Log.d(TAG, "onResume")

        if (pendingNavigation) {

            abrirLogin()

        } else {

            iniciarVideo()
        }
    }

    override fun onPause() {

        resumed = false

        Log.d(TAG, "onPause")

        try {

            if (
                prepared &&
                mediaPlayer?.isPlaying == true
            ) {

                mediaPlayer?.pause()
            }

        } catch (exception: Exception) {

            Log.w(
                TAG,
                "Error pausando el video",
                exception
            )
        }

        super.onPause()
    }

    override fun onStop() {

        if (
            !navigating &&
            !isFinishing &&
            !isChangingConfigurations
        ) {

            // Si pasa a segundo plano, liberar el reproductor
            // y continuar directamente al regresar.
            pendingNavigation = true

            handler.removeCallbacks(fallback)

            liberarReproductor()

            Log.d(
                TAG,
                "Splash interrumpida por segundo plano"
            )
        }

        super.onStop()
    }

    private fun abrirLogin() {

        if (
            navigating ||
            isFinishing ||
            isDestroyed
        ) {

            return
        }

        if (
            !resumed ||
            !hasWindowFocus()
        ) {

            pendingNavigation = true

            return
        }

        navigating = true

        // También evita una segunda reproducción si el video falló o se omitió.
        marcarAperturaIniciada()

        pendingNavigation = false

        handler.removeCallbacks(fallback)

        val loginIntent = Intent(
            this,
            LoginActivity::class.java
        ).apply {

            // Conservar la navegación desde notificaciones push.
            PushAvisens.copiarAviso(
                this@SplashActivity.intent,
                this
            )
        }

        Log.d(
            TAG,
            "Abriendo LoginActivity"
        )

        startActivity(loginIntent)

        finish()

        @Suppress("DEPRECATION")
        overridePendingTransition(
            android.R.anim.fade_in,
            android.R.anim.fade_out
        )
    }

    private fun liberarReproductor() {

        prepared = false

        val player = mediaPlayer

        mediaPlayer = null

        try {

            player?.setOnPreparedListener(null)

            player?.setOnCompletionListener(null)

            player?.setOnErrorListener(null)

            player?.setOnInfoListener(null)

            player?.setOnVideoSizeChangedListener(null)

            player?.release()

        } catch (exception: Exception) {

            Log.w(
                TAG,
                "Error liberando MediaPlayer",
                exception
            )
        }

        try {

            videoSurface?.release()

        } catch (exception: Exception) {

            Log.w(
                TAG,
                "Error liberando Surface",
                exception
            )
        }

        videoSurface = null
    }

    override fun onDestroy() {

        Log.d(TAG, "onDestroy")

        handler.removeCallbacksAndMessages(null)

        textureView?.surfaceTextureListener = null

        liberarReproductor()

        textureView = null

        super.onDestroy()
    }
}