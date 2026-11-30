package com.project.avisensandroid.ui.views

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.util.AttributeSet
import android.view.View
import android.view.animation.DecelerateInterpolator
import androidx.annotation.ColorInt
import androidx.core.content.ContextCompat
import com.project.avisensandroid.R

/**
 * Arco de progreso reutilizable para las tarjetas
 * circulares de Inicio y Sensores.
 *
 * Dibuja el fondo y el progreso sobre la misma circunferencia.
 */
class SensorArcView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null,
    defStyleAttr: Int = 0
) : View(context, attrs, defStyleAttr) {

    private val density = resources.displayMetrics.density

    private val innerRadiusPx = 32f * density
    private val strokeWidthPx = 10f * density

    private val radiusPx =
        innerRadiusPx + strokeWidthPx / 2f

    private var progressFraction = 0f
    private var targetFraction = 0f

    private var progressAnimator: ValueAnimator? = null

    @ColorInt
    private var arcColor: Int = 0xFF3E8E5B.toInt()

    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = strokeWidthPx
        strokeCap = Paint.Cap.ROUND
    }

    private val bounds = RectF()

    private val trackColor =
        ContextCompat.getColor(context, R.color.ring_track)

    fun setProgressFraction(value: Float) {

        val normalized = value
            .takeIf { it.isFinite() }
            ?.coerceIn(0f, 1f)
            ?: 0f

        if (targetFraction == normalized) return

        targetFraction = normalized

        contentDescription =
            "Indicador de progreso ${(normalized * 100).toInt()} por ciento"

        progressAnimator?.cancel()

        progressAnimator = ValueAnimator.ofFloat(
            progressFraction,
            normalized
        ).apply {

            duration = 450L

            interpolator = DecelerateInterpolator()

            addUpdateListener {
                progressFraction = it.animatedValue as Float
                invalidate()
            }

            start()
        }
    }

    override fun onDetachedFromWindow() {

        progressAnimator?.cancel()
        progressAnimator = null

        progressFraction = targetFraction

        super.onDetachedFromWindow()
    }

    fun setArcColor(@ColorInt color: Int) {

        if (arcColor != color) {
            arcColor = color
            invalidate()
        }
    }

    override fun onDraw(canvas: Canvas) {

        super.onDraw(canvas)

        if (width <= 0 || height <= 0) return

        val centerX = width / 2f
        val centerY = height / 2f

        val radius = minOf(
            radiusPx,
            (minOf(width, height) - strokeWidthPx) / 2f
        )

        if (radius <= 0f) return

        bounds.set(
            centerX - radius,
            centerY - radius,
            centerX + radius,
            centerY + radius
        )

        // Anillo de fondo.
        paint.strokeWidth = strokeWidthPx
        paint.color = trackColor

        canvas.drawCircle(
            centerX,
            centerY,
            radius,
            paint
        )

        if (progressFraction <= 0f) return

        // Arco de color sobre la misma circunferencia.
        paint.color = arcColor

        canvas.drawArc(
            bounds,
            -90f,
            270f * progressFraction,
            false,
            paint
        )
    }
}