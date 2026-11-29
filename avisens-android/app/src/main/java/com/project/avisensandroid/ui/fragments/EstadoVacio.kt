package com.project.avisensandroid.ui.fragments

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.project.avisensandroid.R

object EstadoVacio {

    private fun obtenerIconoModerno(icono: Int): Int {
        return when (icono) {

            R.drawable.ic_nav_home,
            R.drawable.ic_nav_inicio ->
                R.drawable.ic_nav_moderno_home

            R.drawable.ic_nav_bodega ->
                R.drawable.ic_nav_moderno_bodega

            R.drawable.ic_nav_bitacora ->
                R.drawable.ic_nav_moderno_bitacora

            R.drawable.ic_nav_alertas ->
                R.drawable.ic_nav_moderno_alertas

            R.drawable.ic_nav_usuarios ->
                R.drawable.ic_nav_moderno_usuarios

            R.drawable.ic_sensor_balanza ->
                R.drawable.ic_estado_moderno_balanza

            else -> icono
        }
    }

    fun crear(
        parent: ViewGroup,
        icono: Int,
        titulo: String,
        descripcion: String,
        accion: String? = null,
        ejecutar: (() -> Unit)? = null
    ): View {

        val vista = LayoutInflater.from(parent.context)
            .inflate(R.layout.estado_vacio, parent, false)

        vista.findViewById<ImageView>(
            R.id.estadoVacioIcono
        ).setImageResource(obtenerIconoModerno(icono))

        vista.findViewById<TextView>(
            R.id.estadoVacioTitulo
        ).text = titulo

        vista.findViewById<TextView>(
            R.id.estadoVacioDescripcion
        ).text = descripcion

        val boton = vista.findViewById<TextView>(
            R.id.estadoVacioAccion
        )

        if (accion != null && ejecutar != null) {

            boton.text = accion
            boton.visibility = View.VISIBLE

            boton.setOnClickListener {
                ejecutar()
            }
        }

        (vista.layoutParams as? ViewGroup.MarginLayoutParams)
            ?.let {

                it.topMargin = (
                        12 * parent.resources.displayMetrics.density
                        ).toInt()

                vista.layoutParams = it
            }

        return vista
    }

    fun juntoA(
        texto: TextView,
        clave: String,
        mostrar: Boolean,
        icono: Int,
        titulo: String,
        descripcion: String
    ) {

        val parent = texto.parent as? LinearLayout ?: return

        val anterior = parent.findViewWithTag<View>(clave)

        if (!mostrar) {

            anterior?.let {
                parent.removeView(it)
            }

            return
        }

        texto.visibility = View.GONE

        if (anterior != null) return

        val tarjeta = crear(
            parent,
            icono,
            titulo,
            descripcion
        ).apply {
            tag = clave
        }

        parent.addView(
            tarjeta,
            parent.indexOfChild(texto) + 1
        )
    }
}