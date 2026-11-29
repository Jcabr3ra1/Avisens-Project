package com.project.avisensandroid.ui.fragments

import android.content.Context
import android.widget.ArrayAdapter
import com.project.avisensandroid.R

/** Shared visual resources for single-selection filters. */
internal class FiltroSpinnerAdapter(context: Context, opciones: List<String>) :
    ArrayAdapter<String>(context, R.layout.spinner_filtro_item, opciones) {
    init {
        setDropDownViewResource(R.layout.spinner_filtro_dropdown_item)
    }
}
