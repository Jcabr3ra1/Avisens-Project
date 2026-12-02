package com.project.avisensandroid.ui.fragments

import android.graphics.Typeface
import android.text.SpannableString
import android.text.Spanned
import android.text.style.StyleSpan
import android.view.Gravity
import android.view.View
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import com.project.avisensandroid.R
import com.project.avisensandroid.model.UserSession

/** Identidad del autor: el ID del servidor determina si corresponde a la cuenta actual. */
internal fun LinearLayout.agregarAutorRegistro(usuarioId: Int) {
    val ctx = context
    fun dp(n: Int) = (n * resources.displayMetrics.density + 0.5f).toInt()
    val color = ContextCompat.getColor(ctx, R.color.text_secondary)
    addView(View(ctx).apply {
        setBackgroundColor(color)
        alpha = 0.22f
    }, LinearLayout.LayoutParams(-1, dp(1)).apply { topMargin = dp(10) })
    val fila = LinearLayout(ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
    }
    fila.addView(ImageView(ctx).apply {
        setImageResource(R.drawable.ic_person_outline)
        setColorFilter(color)
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
    }, LinearLayout.LayoutParams(dp(16), dp(16)).apply { marginEnd = dp(6) })
    fila.addView(TextView(ctx).apply {
        val nombre = if (usuarioId > 0 && UserSession.userId(ctx) == usuarioId) {
            UserSession.name(ctx).trim().takeIf { it.isNotBlank() && it != "Usuario" }
        } else null
        val autor = nombre ?: if (usuarioId > 0) "Usuario #$usuarioId" else "No disponible"
        val prefijo = "Registrado por: "
        text = SpannableString(prefijo + autor).apply {
            setSpan(
                StyleSpan(Typeface.BOLD),
                prefijo.length,
                length,
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
            )
        }
        textSize = 12f
        typeface = Typeface.create("sans-serif", Typeface.NORMAL)
        setTextColor(color)
    }, LinearLayout.LayoutParams(0, -2, 1f))
    addView(fila, LinearLayout.LayoutParams(-1, -2).apply {
        topMargin = dp(8)
        bottomMargin = dp(2)
    })
}
