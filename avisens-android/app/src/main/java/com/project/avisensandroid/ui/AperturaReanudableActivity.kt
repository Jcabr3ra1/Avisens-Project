package com.project.avisensandroid.ui

import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.Gravity
import android.view.Surface
import android.view.TextureView
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.project.avisensandroid.R
import kotlin.math.min
import kotlin.math.roundToInt

/** Reproduce la apertura al restaurar una actividad en un proceso nuevo.
 * No modifica el contenido, la navegación ni el estado restaurado por Android.
 */
abstract class AperturaReanudableActivity : AppCompatActivity() {
    override fun attachBaseContext(newBase: android.content.Context) {
        val escala = AvisensApplication.escalas[AvisensApplication.indiceFuente(newBase)]
        if (escala == 1f) {
            super.attachBaseContext(newBase)
            return
        }
        val config = android.content.res.Configuration().apply {
            fontScale = newBase.resources.configuration.fontScale * escala
        }
        super.attachBaseContext(newBase.createConfigurationContext(config))
    }

    private val aperturaHandler = Handler(Looper.getMainLooper())
    private var capaApertura: FrameLayout? = null
    private var texturaApertura: TextureView? = null
    private var reproductorApertura: MediaPlayer? = null
    private var superficieApertura: Surface? = null
    private var aperturaPreparada = false
    private var aperturaEnPrimerPlano = false
    private var reproduciendoApertura = false
    private val limiteApertura = Runnable {
        if (capaApertura != null) {
            Log.w(TAG, "Tiempo máximo de apertura restaurada")
            SplashActivity.marcarAperturaIniciada()
            retirarApertura()
        }
    }

    companion object {
        private const val TAG = "AvisensSplash"
        private const val LIMITE_MS = 4500L
    }

    override fun onPostResume() {
        super.onPostResume()
        aperturaEnPrimerPlano = true
        if (isFinishing || isDestroyed || SplashActivity.yaInicioApertura()) return
        if (capaApertura == null) mostrarAperturaRestaurada()
        iniciarAperturaSiLista()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) iniciarAperturaSiLista()
    }

    private fun mostrarAperturaRestaurada() {
        val decor = window.decorView as? FrameLayout ?: return
        Log.d(
            TAG,
            "Restauración en proceso nuevo: ${javaClass.simpleName}, PID: ${android.os.Process.myPid()}"
        )
        val capa = FrameLayout(this).apply {
            setBackgroundColor(ContextCompat.getColor(context, R.color.adaptive_splash_bg))
            isClickable = true
            // La capa consume los toques mientras está visible.
            elevation = 100f * resources.displayMetrics.density
        }
        val textura = TextureView(this).apply {
            alpha = 0f
            isOpaque = true
        }
        capaApertura = capa
        texturaApertura = textura
        capa.addView(textura, FrameLayout.LayoutParams(1, 1, Gravity.CENTER))
        // Misma proporción y escala que SplashActivity.
        capa.addOnLayoutChangeListener { _, l, t, r, b, _, _, _, _ ->
            val ancho = r - l
            val alto = b - t
            if (ancho > 0 && alto > 0) {
                val escala = min(
                    ancho / 320f, min(
                        alto / 420f,
                        420f * resources.displayMetrics.density / 300f
                    )
                )
                val w = (300f * escala).roundToInt().coerceAtLeast(1)
                val h = (420f * escala).roundToInt().coerceAtLeast(1)
                val params = textura.layoutParams as FrameLayout.LayoutParams
                if (params.width != w || params.height != h) {
                    params.width = w
                    params.height = h
                    textura.layoutParams = params
                }
            }
        }
        textura.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
            override fun onSurfaceTextureAvailable(
                surface: SurfaceTexture,
                width: Int,
                height: Int
            ) {
                if (capaApertura === capa) prepararApertura(surface)
            }

            override fun onSurfaceTextureSizeChanged(
                surface: SurfaceTexture,
                width: Int,
                height: Int
            ) = Unit

            override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
                if (capaApertura === capa) finalizarApertura()
                return true
            }

            override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {
                if (capaApertura === capa && reproduciendoApertura) textura.alpha = 1f
            }
        }
        try {
            decor.addView(
                capa, FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
            aperturaHandler.postDelayed(limiteApertura, LIMITE_MS)
        } catch (error: Exception) {
            Log.e(TAG, "No se pudo agregar la apertura restaurada", error)
            finalizarApertura()
        }
    }

    private fun prepararApertura(texture: SurfaceTexture) {
        if (capaApertura == null || reproductorApertura != null || isFinishing || isDestroyed) return
        try {
            val surface = Surface(texture)
            superficieApertura = surface
            val player = MediaPlayer()
            reproductorApertura = player
            player.setSurface(surface)
            resources.openRawResourceFd(R.raw.avisens_splash_hd).use { fd ->
                player.setDataSource(fd.fileDescriptor, fd.startOffset, fd.length)
            }
            player.isLooping = false
            player.setVolume(0f, 0f)
            player.setOnPreparedListener {
                if (reproductorApertura === it) {
                    aperturaPreparada = true
                    iniciarAperturaSiLista()
                }
            }
            player.setOnInfoListener { actual, what, _ ->
                if (reproductorApertura === actual && reproduciendoApertura &&
                    what == MediaPlayer.MEDIA_INFO_VIDEO_RENDERING_START
                ) {
                    texturaApertura?.alpha = 1f
                    Log.d(TAG, "Primer fotograma de apertura restaurada")
                    true
                } else false
            }
            player.setOnCompletionListener {
                if (reproductorApertura === it) {
                    Log.d(TAG, "Apertura restaurada finalizada: ${javaClass.simpleName}")
                    finalizarApertura()
                }
            }
            player.setOnErrorListener { actual, what, extra ->
                if (reproductorApertura === actual) {
                    Log.e(TAG, "Error de apertura restaurada: $what, $extra")
                    finalizarApertura()
                }
                true
            }
            player.prepareAsync()
        } catch (error: Exception) {
            Log.e(TAG, "Error preparando apertura restaurada", error)
            finalizarApertura()
        }
    }

    private fun iniciarAperturaSiLista() {
        if (!aperturaPreparada || !aperturaEnPrimerPlano || !hasWindowFocus() ||
            reproduciendoApertura || capaApertura == null || isFinishing || isDestroyed
        ) return
        try {
            val player = reproductorApertura ?: return
            player.start()
            reproduciendoApertura = true
            SplashActivity.marcarAperturaIniciada()
            Log.d(TAG, "Video de restauración iniciado: ${javaClass.simpleName}")
        } catch (error: Exception) {
            Log.e(TAG, "Error iniciando apertura restaurada", error)
            finalizarApertura()
        }
    }

    private fun finalizarApertura() {
        SplashActivity.marcarAperturaIniciada()
        retirarApertura()
    }

    private fun retirarApertura() {
        aperturaHandler.removeCallbacks(limiteApertura)
        val capa = capaApertura
        capaApertura = null
        aperturaPreparada = false
        reproduciendoApertura = false
        val player = reproductorApertura
        reproductorApertura = null
        try {
            player?.setOnPreparedListener(null)
            player?.setOnCompletionListener(null)
            player?.setOnInfoListener(null)
            player?.setOnErrorListener(null)
            player?.release()
        } catch (error: Exception) {
            Log.w(TAG, "Error liberando video de restauración", error)
        }
        try {
            superficieApertura?.release()
        } catch (error: Exception) {
            Log.w(TAG, "Error liberando superficie de restauración", error)
        }
        superficieApertura = null
        // Mantener el listener hasta separar la vista: su callback devuelve true
        // para que TextureView libere su SurfaceTexture.
        if (capa != null) (capa.parent as? ViewGroup)?.removeView(capa)
        texturaApertura?.surfaceTextureListener = null
        texturaApertura = null
    }

    override fun onPause() {
        aperturaEnPrimerPlano = false
        retirarApertura()
        super.onPause()
    }

    override fun onDestroy() {
        retirarApertura()
        super.onDestroy()
    }

    // Compatibilidad con las llamadas existentes al abrir la cámara.
    // En un proceso vivo no se vuelve a reproducir el video.
    protected fun omitirAperturaPorActividadExterna() = Unit
    protected fun cancelarOmisionApertura() = Unit
}
