package com.project.avisensandroid.ui.fragments

import android.view.View
import android.widget.LinearLayout
import com.project.avisensandroid.model.VariableSensor

/** Reorganiza las tarjetas originales sin perder sus IDs ni listeners. */
internal class TarjetasSensores(private val tarjetas: List<Pair<VariableSensor, View>>) {
    private val filas = tarjetas.map { it.second.parent as LinearLayout }.distinct()
        .sortedBy { (it.parent as LinearLayout).indexOfChild(it) }
    private val ordenadas = tarjetas.sortedWith(compareBy(
        { filas.indexOf(it.second.parent as LinearLayout) },
        { (it.second.parent as LinearLayout).indexOfChild(it.second) }
    ))
    private var anteriores: Set<VariableSensor>? = null

    fun mostrar(variables: Set<VariableSensor>) {
        if (anteriores == variables) return
        anteriores = variables.toSet()
        filas.forEach { fila ->
            fila.removeAllViews()
            fila.visibility = View.GONE
        }
        val visibles = ordenadas.filter { it.first in variables }.map { it.second }
        visibles.chunked(2).forEachIndexed { indice, grupo ->
            val fila = filas[indice]
            fila.visibility = View.VISIBLE
            grupo.forEachIndexed { posicion, tarjeta ->
                if (posicion > 0) {
                    val espacio = (12 * fila.resources.displayMetrics.density + 0.5f).toInt()
                    fila.addView(View(fila.context), LinearLayout.LayoutParams(espacio, 1))
                }
                tarjeta.visibility = View.VISIBLE
                fila.addView(tarjeta, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
            }
        }
    }
}
