package com.project.avisensandroid.ui.fragments

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.project.avisensandroid.R

/** Presentación solamente: no consulta la API ni modifica registros locales. */
object EstadoVacio {
    fun crear(parent: ViewGroup, icono: Int, titulo: String, descripcion: String,
              accion: String? = null, ejecutar: (() -> Unit)? = null): View {
        val vista = LayoutInflater.from(parent.context).inflate(R.layout.estado_vacio, parent, false)
        vista.findViewById<ImageView>(R.id.estadoVacioIcono).setImageResource(icono)
        vista.findViewById<TextView>(R.id.estadoVacioTitulo).text = titulo
        vista.findViewById<TextView>(R.id.estadoVacioDescripcion).text = descripcion
        val boton = vista.findViewById<TextView>(R.id.estadoVacioAccion)
        if (accion != null && ejecutar != null) {
            boton.text = accion
            boton.visibility = View.VISIBLE
            boton.setOnClickListener { ejecutar() }
        }
        (vista.layoutParams as? ViewGroup.MarginLayoutParams)?.let {
            it.topMargin = (12 * parent.resources.displayMetrics.density).toInt()
            vista.layoutParams = it
        }
        return vista
    }

    // Para los mensajes que ya existen en un LinearLayout, sin cambiar sus IDs.
    fun juntoA(texto: TextView, clave: String, mostrar: Boolean, icono: Int,
               titulo: String, descripcion: String) {
        val parent = texto.parent as? LinearLayout ?: return
        val anterior = parent.findViewWithTag<View>(clave)
        if (!mostrar) {
            anterior?.let { parent.removeView(it) }
            return
        }
        texto.visibility = View.GONE
        if (anterior != null) return
        val tarjeta = crear(parent, icono, titulo, descripcion).apply { tag = clave }
        parent.addView(tarjeta, parent.indexOfChild(texto) + 1)
    }
}
