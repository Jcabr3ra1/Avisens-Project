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
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.project.avisensandroid.R
import com.project.avisensandroid.controller.PushAvisens
import kotlin.math.min
import kotlin.math.roundToInt

class SplashActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())

    private var textureView: TextureView? = null
    private var mediaPlayer: MediaPlayer? = null
    private var videoSurface: Surface? = null

    private var prepared = false
    private var resumed = false
    private var systemSplashExited = false
    private var navigating = false
    private var pendingNavigation = false

    private val fallback = Runnable {
        abrirLogin()
    }

    override fun onCreate(savedInstanceState: Bundle?) {

        val launchScreen = installSplashScreen()

        delegate.localNightMode =
            AppCompatDelegate.MODE_NIGHT_NO

        super.onCreate(savedInstanceState)

        if (!isTaskRoot &&
            intent.action == Intent.ACTION_MAIN &&
            intent.hasCategory(Intent.CATEGORY_LAUNCHER)
        ) {
            finish()
            return
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(
                ContextCompat.getColor(
                    context,
                    R.color.adaptive_splash_bg
                )
            )
        }

        val texture = TextureView(this).apply {
            alpha = 0f
            isOpaque = true
        }

        textureView = texture

        root.addView(
            texture,
            FrameLayout.LayoutParams(
                1,
                1,
                Gravity.CENTER
            )
        )

        // Conserva las proporciones originales de la animación.
        root.addOnLayoutChangeListener { _, left, top, right, bottom,
                                         _, _, _, _ ->

            val width = right - left
            val height = bottom - top

            if (width > 0 && height > 0) {

                val scale = min(
                    width / 320f,
                    min(
                        height / 420f,
                        420f *
                                resources.displayMetrics.density /
                                300f
                    )
                )

                val videoWidth =
                    (300f * scale)
                        .roundToInt()
                        .coerceAtLeast(1)

                val videoHeight =
                    (420f * scale)
                        .roundToInt()
                        .coerceAtLeast(1)

                val params =
                    texture.layoutParams as FrameLayout.LayoutParams

                if (
                    params.width != videoWidth ||
                    params.height != videoHeight
                ) {
                    params.width = videoWidth
                    params.height = videoHeight
                    texture.layoutParams = params
                }
            }
        }

        texture.surfaceTextureListener =
            object : TextureView.SurfaceTextureListener {

                override fun onSurfaceTextureAvailable(
                    surface: SurfaceTexture,
                    width: Int,
                    height: Int
                ) {
                    prepararVideo(surface)
                }

                override fun onSurfaceTextureSizeChanged(
                    surface: SurfaceTexture,
                    width: Int,
                    height: Int
                ) {
                    // No requiere modificaciones.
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
                    if (
                        prepared &&
                        texture.alpha == 0f
                    ) {
                        texture.alpha = 1f
                    }
                }
            }

        setContentView(root)

        // Esperar a que termine la pantalla nativa de Android.
        launchScreen.setOnExitAnimationListener { provider ->

            provider.remove()

            systemSplashExited = true

            iniciarVideo()
        }

        // Evita bloquear el inicio si falla el reproductor.
        handler.postDelayed(fallback, 8000L)
    }

    private fun prepararVideo(
        surfaceTexture: SurfaceTexture
    ) {

        if (
            navigating ||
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

            // Cargar el video HD desde res/raw.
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

            // Splash sin sonido.
            player.setVolume(0f, 0f)

            player.setOnPreparedListener {

                if (mediaPlayer !== it) {
                    return@setOnPreparedListener
                }

                prepared = true

                iniciarVideo()
            }

            player.setOnInfoListener { _, what, _ ->

                if (
                    what ==
                    MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START
                ) {

                    textureView?.alpha = 1f

                    true

                } else {
                    false
                }
            }

            // Abrir el login al finalizar el video.
            player.setOnCompletionListener {

                abrirLogin()
            }

            player.setOnErrorListener { _, what, extra ->

                Log.e(
                    "AvisensSplash",
                    "Error reproduciendo video: $what, $extra"
                )

                abrirLogin()

                true
            }

            player.prepareAsync()

        } catch (exception: Exception) {

            Log.e(
                "AvisensSplash",
                "Error preparando la Splash Screen",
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
            !systemSplashExited ||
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
            }

        } catch (exception: Exception) {

            Log.e(
                "AvisensSplash",
                "Error iniciando la reproducción",
                exception
            )

            abrirLogin()
        }
    }

    override fun onResume() {

        super.onResume()

        resumed = true

        if (pendingNavigation) {

            abrirLogin()

        } else {

            iniciarVideo()
        }
    }

    override fun onPause() {

        resumed = false

        try {

            if (
                prepared &&
                mediaPlayer?.isPlaying == true
            ) {

                mediaPlayer?.pause()
            }

        } catch (exception: Exception) {

            Log.w(
                "AvisensSplash",
                "Error pausando el video",
                exception
            )
        }

        super.onPause()
    }

    private fun abrirLogin() {

        if (
            navigating ||
            isFinishing ||
            isDestroyed
        ) {
            return
        }

        if (!resumed) {

            pendingNavigation = true

            return
        }

        navigating = true

        handler.removeCallbacks(fallback)

        // Conservar la transición sin liberar la
        // superficie antes de abrir el login.
        val loginIntent = Intent(
            this,
            LoginActivity::class.java
        ).apply {

            // Mantener la integración de Firebase Push.
            PushAvisens.copiarAviso(
                this@SplashActivity.intent,
                this
            )
        }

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

            player?.release()

        } catch (exception: Exception) {

            Log.w(
                "AvisensSplash",
                "Error liberando el reproductor",
                exception
            )
        }

        videoSurface?.release()

        videoSurface = null
    }

    override fun onDestroy() {

        handler.removeCallbacksAndMessages(null)

        textureView?.surfaceTextureListener = null

        liberarReproductor()

        textureView = null

        super.onDestroy()
    }
}