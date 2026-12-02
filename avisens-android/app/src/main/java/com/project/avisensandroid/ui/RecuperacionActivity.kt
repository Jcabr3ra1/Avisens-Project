package com.project.avisensandroid.ui

import android.content.Intent
import android.os.Bundle

/**
 * Compatibilidad con intents antiguos: el flujo legado con token temporal fue
 * sustituido por la recuperación asistida de #393.
 */
class RecuperacionActivity : AperturaReanudableActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(Intent(this, RecuperarPasswordActivity::class.java).apply {
            putExtra(
                RecuperarPasswordActivity.EXTRA_USERNAME,
                intent.getStringExtra("username").orEmpty()
            )
        })
        finish()
    }
}
