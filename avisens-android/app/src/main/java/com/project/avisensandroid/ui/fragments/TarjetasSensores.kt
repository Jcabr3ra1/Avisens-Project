package com.project.avisensandroid.ui.fragments

import android.view.LayoutInflater
import android.view.View
import android.widget.LinearLayout
import com.project.avisensandroid.databinding.ItemSensorFisicoBinding
import com.project.avisensandroid.model.ClasificadorSensores
import com.project.avisensandroid.model.SensorResponse
import com.project.avisensandroid.model.VariableSensor

/** Grid compartida: una tarjeta persistente por ID de sensor físico. */
internal class TarjetasSensores(tarjetas: List<Pair<VariableSensor, View>>) {
    private val filasOriginales = tarjetas.map { it.second.parent as LinearLayout }.distinct()
    private val padre = filasOriginales.first().parent as LinearLayout
    private val grid = LinearLayout(padre.context).apply { orientation = LinearLayout.VERTICAL }
    private val tarjetasPorId = linkedMapOf<Int, ItemSensorFisicoBinding>()
    private var orden = emptyList<Int>()

    init {
        val indice = filasOriginales.minOf { padre.indexOfChild(it) }
        padre.addView(grid, indice, LinearLayout.LayoutParams(-1, -2))
        filasOriginales.forEach { it.visibility = View.GONE }
        grid.visibility = View.GONE
    }

    fun limpiar() {
        grid.removeAllViews()
        tarjetasPorId.clear()
        orden = emptyList()
        grid.visibility = View.GONE
    }

    fun mostrar(sensores: List<SensorResponse>): List<Pair<SensorResponse, ItemSensorFisicoBinding>> {
        val lista = sensores.distinctBy { it.id }.sortedWith(
            compareBy<SensorResponse>(
                { ClasificadorSensores.variableDe(it)?.ordinal ?: Int.MAX_VALUE }, { it.id }
        ))
        val ids = lista.map { it.id }
        if (ids != orden) {
            // Solo reconstruir la disposición si cambia el catálogo, no con cada lectura.
            tarjetasPorId.values.forEach { tarjeta ->
                (tarjeta.root.parent as? LinearLayout)?.removeView(tarjeta.root)
            }
            grid.removeAllViews()
            tarjetasPorId.keys.retainAll(ids.toSet())
            val dp = grid.resources.displayMetrics.density
            val espacio = (12 * dp + .5f).toInt()
            lista.chunked(2).forEach { grupo ->
                val fila =
                    LinearLayout(grid.context).apply { orientation = LinearLayout.HORIZONTAL }
                grid.addView(fila, LinearLayout.LayoutParams(-1, -2).apply { topMargin = espacio })
                grupo.forEachIndexed { i, sensor ->
                    if (i > 0) fila.addView(
                        View(grid.context),
                        LinearLayout.LayoutParams(espacio, 1)
                    )
                    val tarjeta = tarjetasPorId.getOrPut(sensor.id) {
                        ItemSensorFisicoBinding.inflate(
                            LayoutInflater.from(grid.context),
                            fila,
                            false
                        )
                    }
                    fila.addView(tarjeta.root, LinearLayout.LayoutParams(0, -2, 1f))
                }
                if (grupo.size == 1) {
                    fila.addView(View(grid.context), LinearLayout.LayoutParams(espacio, 1))
                    fila.addView(View(grid.context), LinearLayout.LayoutParams(0, 1, 1f))
                }
            }
            orden = ids
        }
        grid.visibility = if (lista.isEmpty()) View.GONE else View.VISIBLE
        return lista.map { sensor -> sensor to tarjetasPorId.getValue(sensor.id) }
    }

    fun nombreCorto(
        sensor: SensorResponse,
        sensores: List<SensorResponse>,
        nombre: String
    ): String {
        val tipo = ClasificadorSensores.variableDe(sensor)
        val grupo = sensores.filter { ClasificadorSensores.variableDe(it) == tipo }
            .distinctBy { it.id }.sortedBy { it.id }
        val numero = grupo.indexOfFirst { it.id == sensor.id } + 1
        return if (grupo.size > 1 && numero > 0) "$nombre-$numero" else nombre
    }

    fun valores() = tarjetasPorId.values.map { it.valorSensor }
}