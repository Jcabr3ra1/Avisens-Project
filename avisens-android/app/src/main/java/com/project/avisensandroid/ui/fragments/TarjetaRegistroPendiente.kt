package com.project.avisensandroid.ui.fragments

import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.core.content.ContextCompat
import com.project.avisensandroid.R
import com.project.avisensandroid.databinding.ItemRegistroPendienteBinding
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

internal object TarjetaRegistroPendiente {
    fun crear(padre: ViewGroup, item: JSONObject, datos: JSONObject, galpon: String): View {
        val b =
            ItemRegistroPendienteBinding.inflate(LayoutInflater.from(padre.context), padre, false)
        val contexto = padre.context
        val estado = item.optString("estado")
        val revisar = estado in setOf("REVISAR", "REVISAR_STOCK", "ERROR_STOCK")
        b.pendienteGalpon.text = "Registro pendiente · Lote #${datos.optInt("lote_id")}"
        b.pendienteEstado.text = if (revisar) "Por revisar" else "Pendiente"
        val formato =
            NumberFormat.getNumberInstance(Locale("es", "CO")).apply { maximumFractionDigits = 3 }

        fun numero(clave: String, unidad: String): String? =
            datos.optDouble(clave).takeIf { it.isFinite() }?.let { "${formato.format(it)} $unidad" }

        fun texto(clave: String): String? =
            datos.optString(clave).takeIf { it.isNotBlank() && it != "null" }
        val (titulo, valores) = when (item.optString("tipo")) {
            "consumo" -> "Registro de consumo" to listOfNotNull(
                numero(
                    "alimento_kg",
                    "kg alimento"
                ), numero("agua_litros", "L agua")
            )

            "pesaje" -> "Registro de pesaje" to listOfNotNull(
                numero("peso_promedio_g", "g"),
                numero("cantidad_aves_pesadas", "aves pesadas")
            )

            "sanitario" -> "Registro sanitario" to listOfNotNull(
                numero("cantidad_aves", "aves"),
                texto("diagnostico"),
                texto("tipo")
            )

            else -> "Registro local" to emptyList()
        }
        b.pendienteTipo.text = titulo
        b.pendienteValores.text = valores.joinToString(" · ")
        b.pendienteValores.visibility = if (valores.isEmpty()) View.GONE else View.VISIBLE
        if (item.optString("tipo") == "pesaje") {
            val nota = texto("observaciones")?.trim().orEmpty()
            if (nota.isNotBlank()) {
                val contenedor = b.pendienteValores.parent as ViewGroup
                val observaciones = android.widget.TextView(contexto).apply {
                    text = "Observaciones: $nota"
                    textSize = 13f
                    setTextColor(ContextCompat.getColor(contexto, R.color.text_secondary))
                    layoutParams = android.widget.LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    ).apply {
                        topMargin = (4 * resources.displayMetrics.density).toInt()
                    }
                }
                contenedor.addView(observaciones, contenedor.indexOfChild(b.pendienteValores) + 1)
            }
        }
        b.pendienteMensaje.text = when (estado) {
            "REVISAR" -> "Envío por confirmar. No repitas el registro."
            "REVISAR_STOCK" -> "Consumo confirmado; descuento por verificar."
            "ERROR_STOCK" -> "Consumo confirmado; descuento rechazado. ${item.optString("error")}"
            "STOCK" -> "Consumo confirmado; descuento pendiente."
            "FOTO" -> "Registro confirmado; fotografía pendiente."
            else -> "Pendiente de sincronización automática"
        }
        b.pendienteEstado.setTextColor(ContextCompat.getColor(contexto, R.color.orange_badge_text))
        return b.root
    }
}
