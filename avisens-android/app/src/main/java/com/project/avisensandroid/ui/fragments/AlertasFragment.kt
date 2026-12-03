package com.project.avisensandroid.ui.fragments


import com.project.avisensandroid.ui.ColoresAdaptativos
import android.app.Dialog
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.ArrayAdapter
import android.widget.EditText
import android.widget.Button
import android.text.InputType
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import android.widget.ProgressBar
import com.google.android.material.button.MaterialButton
import com.project.avisensandroid.R
import com.project.avisensandroid.controller.RetrofitClient
import com.project.avisensandroid.databinding.Po05AlertasOpBinding
import com.project.avisensandroid.model.InsumoResponse
import com.project.avisensandroid.model.LoteResponse
import com.project.avisensandroid.model.AlertaResponse
import com.project.avisensandroid.model.CerrarAlertaRequest
import com.project.avisensandroid.model.PaginatedResponse
import com.project.avisensandroid.model.UsuarioGestionResponse
import com.project.avisensandroid.model.UserRole
import com.project.avisensandroid.ui.MainActivity
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.Job
import com.project.avisensandroid.controller.ApiService
import java.util.Locale

class AlertasFragment : BaseBottomNavFragment() {
    private val entradaTarjetas = AnimacionesTarjetas()


    private var _binding: Po05AlertasOpBinding? = null
    private val binding get() = _binding!!

    private var alertas: List<AlertaResponse> = emptyList()
    private var alertasStock: List<InsumoResponse> = emptyList()

    private enum class Pestana { ACTIVAS, ESCALADAS, HISTORIAL }

    private var pestanaActual = Pestana.ACTIVAS
    private var lotesActivos: List<LoteResponse> = emptyList()

    private var limiteCriticaMin = 15
    private var limiteGeneralMin = 30
    private var limitesConfirmados = false
    private val contadoresEscalamiento = mutableListOf<() -> Unit>()

    private var selectorAnimado: SelectorAnimado? = null

    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?
    ): View {
        _binding = Po05AlertasOpBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        super.onViewCreated(view, savedInstanceState)
        entradaTarjetas.reiniciar()
        alcanceCarga = null
        configurarBottomNav(R.id.nav_alertas)
        // Animar el título solo al crear la vista, nunca durante el refresco.
        AnimacionesTarjetas().mostrar(binding.tvTituloAlertas, "titulo_apartado", true)
        binding.tabActivas.setOnClickListener {
            cambiarPestana(Pestana.ACTIVAS)
        }

        binding.tabHistorial.setOnClickListener {
            cambiarPestana(Pestana.HISTORIAL)
        }

        binding.tabEscaladas.setOnClickListener {
            cambiarPestana(Pestana.ESCALADAS)
        }
        binding.tabEscaladas.visibility = if (esPropietario()) View.VISIBLE else View.GONE
        aplicarEstiloBarra(binding.tabActivas.parent as android.view.ViewGroup)
        selectorAnimado = SelectorAnimado(
            binding.tabActivas.parent as android.view.ViewGroup,
            R.drawable.bg_bitacora_tab_selected
        )
        pintarTabs()

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                while (true) {
                    contadoresEscalamiento.forEach { it() }
                    delay(1000L)
                }
            }
        }

        // La carga se hace en onResume, también al regresar de Inicio.
    }

    override fun onResume() {
        super.onResume()
        if (_binding != null) cargarAlertas()
    }

    fun actualizarAlRecuperarInternet() {
        if (_binding != null && isAdded) cargarAlertas()
    }

    fun actualizarSilenciosamente() {
        if (_binding != null && isAdded) cargarAlertas(silenciosa = true)
    }

    private var cargaAlertas: Job? = null
    private var listaPintada = false
    private var ultimaPintura = 0L
    private var alcanceCarga: Pair<Int?, Int?>? = null

    private suspend fun consultarAlertas(api: ApiService, granjaId: Int?, galponId: Int?) =
        coroutineScope {
            val consultaAlertas = async {
                if (galponId != null) {
                    val todas = mutableListOf<AlertaResponse>()
                    var paginaAlertas = 1
                    var hayMasAlertas = true
                    while (hayMasAlertas) {
                        val response = api.listarAlertasDeGalpon(
                            galponId = galponId, page = paginaAlertas, limit = 100
                        )
                        if (!response.isSuccessful) {
                            throw IllegalStateException("Código ${response.code()}")
                        }
                        val cuerpo = response.body()
                            ?: throw IllegalStateException("Respuesta vacía al consultar alertas")
                        todas.addAll(cuerpo.data)
                        hayMasAlertas = paginaAlertas < cuerpo.meta.totalPages
                        paginaAlertas++
                    }
                    todas
                } else emptyList()
            }
            // Los insumos pertenecen a granjas, NO a galpones. Se consultan
            // con el filtro de acceso que ya aplica el backend por rol.
            val consultaStock = async {
                val stockBajo = mutableListOf<InsumoResponse>()
                var pagina = 1
                var continuar = true
                while (continuar) {
                    val insumosResponse = api.listarInsumos(page = pagina, limit = 100)
                    if (!insumosResponse.isSuccessful) {
                        throw IllegalStateException("No se pudo consultar Bodega: ${insumosResponse.code()}")
                    }
                    val cuerpo = insumosResponse.body()
                        ?: throw IllegalStateException("Respuesta vacía al consultar Bodega")
                    stockBajo.addAll(cuerpo.data.filter { insumo ->
                        insumo.activo &&
                                (granjaId == null || insumo.granja_id == granjaId) &&
                                (insumo.stock_minimo ?: 0.0) > 0.0 &&
                                (insumo.stock_actual
                                    ?: Double.POSITIVE_INFINITY) <= (insumo.stock_minimo ?: 0.0)
                    })
                    continuar = pagina < cuerpo.meta.totalPages
                    pagina++
                }
                stockBajo
            }
            // El inventario pertenece a la granja. Consultamos los lotes
            // exclusivamente para identificar el código real cuando no
            // exista ambigüedad; un error aquí no oculta las alertas.
            val consultaLotes = async {
                try {
                    val lotes = mutableListOf<LoteResponse>()
                    var paginaLotes = 1
                    var hayMas = true
                    while (hayMas) {
                        val respuesta = api.listarLotesCompletos(
                            page = paginaLotes, limit = 100
                        )
                        if (!respuesta.isSuccessful) {
                            throw IllegalStateException("No se pudieron consultar los lotes")
                        }
                        val cuerpo = respuesta.body()
                            ?: throw IllegalStateException("Respuesta vacía de lotes")
                        lotes.addAll(cuerpo.data.filter {
                            it.estado.equals("activo", ignoreCase = true)
                        })
                        hayMas = paginaLotes < cuerpo.meta.totalPages
                        paginaLotes++
                    }
                    lotes
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    emptyList()
                }
            }
            val lista = consultaAlertas.await()
            val historial = if (lista.isNotEmpty()) {
                try {
                    val respuesta = api.historialEscalamientos()
                    if (respuesta.isSuccessful) {
                        val cuerpo = respuesta.body()
                        cuerpo?.config?.let { config ->
                            if (config.limite_critica_min > 0 && config.limite_general_min > 0) {
                                limiteCriticaMin = config.limite_critica_min
                                limiteGeneralMin = config.limite_general_min
                                limitesConfirmados = true
                            }
                        }
                        cuerpo?.data.orEmpty().associateBy { it.alerta_id }
                    } else emptyMap()
                } catch (e: CancellationException) {
                    throw e
                } catch (_: Exception) {
                    emptyMap()
                }
            } else emptyMap()
            Triple(
                lista.map { it.copy(historialEscalamiento = historial[it.id]) },
                consultaStock.await(), consultaLotes.await()
            )
        }

    private fun cargarAlertas(silenciosa: Boolean = false, forzar: Boolean = false) {
        val main = activity as? MainActivity ?: return
        val granjaId = main.obtenerGranjaSeleccionadaId()
        val galponId = main.obtenerGalponSeleccionadoId()
        val alcance = granjaId to galponId
        if (!forzar && silenciosa && cargaAlertas?.isActive == true && alcanceCarga == alcance) return
        cargaAlertas?.cancel()
        if (alcanceCarga != alcance) {
            alertas = emptyList()
            alertasStock = emptyList()
            lotesActivos = emptyList()
            alcanceCarga = alcance
            listaPintada = false
            entradaTarjetas.reiniciar()
            actualizarResumen()
            contadoresEscalamiento.clear()
            binding.containerAlertas.removeAllViews()
        }
        cargaAlertas = viewLifecycleOwner.lifecycleScope.launch {
            suspend fun pintar(datos: Triple<List<AlertaResponse>, List<InsumoResponse>, List<LoteResponse>>) {
                if (_binding == null) return
                if (listaPintada && alertas == datos.first && alertasStock == datos.second && lotesActivos == datos.third) return
                if (listaPintada) {
                    val espera = 1600L - (android.os.SystemClock.elapsedRealtime() - ultimaPintura)
                    if (espera > 0) kotlinx.coroutines.delay(espera)
                }
                if (_binding == null) return
                alertas = datos.first
                alertasStock = datos.second
                lotesActivos = datos.third
                actualizarResumen()
                pintarTabs()
                listaPintada = true
                mostrarLista()
                ultimaPintura = android.os.SystemClock.elapsedRealtime()
            }

            var cacheMostrada = false
            try {
                if (!silenciosa) {
                    try {
                        pintar(consultarAlertas(RetrofitClient.apiCache, granjaId, galponId))
                        cacheMostrada = true
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                    }
                }
                pintar(consultarAlertas(RetrofitClient.api, granjaId, galponId))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (!silenciosa && !cacheMostrada && _binding != null) {
                    Toast.makeText(
                        requireContext(),
                        "No se pudieron cargar las alertas",
                        Toast.LENGTH_SHORT
                    ).show()
                }
            }
        }
    }

    private fun actualizarResumen() {
        val alertasActivas = alertas.filterNot { estaCerrada(it) }
        val activas = alertasActivas.size + alertasStock.size
        val historial = alertas.count { estaCerrada(it) }
        val criticas = alertasActivas.count {
            it.criticidad.equals("alta", true) || it.criticidad.equals("critica", true)
        } + alertasStock.size
        val advertencias = activas - criticas

        binding.tvBadgeActivas.text = activas.toString()
        binding.tvBadgeActivas.visibility =
            View.GONE // Al abrir Alertas, el indicador de lectura desaparece
        val escaladas = alertas.count { it.escalado_a_id != null }
        binding.tvBadgeEscaladas.text = escaladas.toString()
        binding.tvBadgeEscaladas.visibility =
            View.GONE // Se mantienen las alertas escaladas en su pestaña
        binding.tvBadgeHistorial.text = historial.toString()
        binding.tvBadgeHistorial.visibility =
            View.GONE // Historial disponible, sin indicador de no leído
        binding.tvCriticas.text = "●  $criticas críticas"
        binding.tvAdvertencias.text = "●  $advertencias advertencias"
        actualizarVisibilidadContadores()
        actualizarTextoResumen()
    }

    private fun actualizarVisibilidadContadores() {
        if (_binding == null) return
        val mostrar = pestanaActual == Pestana.ACTIVAS &&
                (alertas.any { !estaCerrada(it) } || alertasStock.isNotEmpty())
        val visibilidad = if (mostrar) View.VISIBLE else View.GONE
        (binding.tvCriticas.parent as View).visibility = visibilidad
        binding.tvCriticas.visibility = visibilidad
        binding.tvAdvertencias.visibility = visibilidad
    }

    private fun estaCerrada(alerta: AlertaResponse): Boolean =
        alerta.estado.trim().equals("cerrada", ignoreCase = true)

    private fun esPropietario(): Boolean =
        (activity as? MainActivity)?.obtenerRolActual() == UserRole.PROPIETARIO

    private fun actualizarTextoResumen() {
        if (_binding == null) return
        val activas = alertas.count { !estaCerrada(it) } + alertasStock.size
        binding.tvResumenAlertas.text = when (pestanaActual) {
            Pestana.ACTIVAS -> if (activas == 1)
                "1 alerta activa en el galpón o la granja seleccionada"
            else "$activas alertas activas en el galpón o la granja seleccionada"
            Pestana.HISTORIAL -> "Alertas cerradas del galpón seleccionado"
            Pestana.ESCALADAS -> "Alertas escaladas del galpón seleccionado"
        }
    }

    private fun cambiarPestana(nueva: Pestana) {
        if (nueva == pestanaActual) return
        val direccion = if (nueva.ordinal > pestanaActual.ordinal) 1 else -1
        pestanaActual = nueva
        entradaTarjetas.reiniciar()
        pintarTabs()
        mostrarLista()

        // Desplazar solo la lista; el selector y los encabezados quedan fijos.
        val lista = binding.containerAlertas
        val distancia = lista.width.takeIf { it > 0 }
            ?: lista.resources.displayMetrics.widthPixels
        lista.animate().cancel()
        lista.translationX = direccion * distancia.toFloat()
        lista.animate().translationX(0f).setStartDelay(0L).setDuration(250L)
            .setInterpolator(android.view.animation.DecelerateInterpolator()).start()
    }

    private fun pintarTabs() {
        if (_binding == null) return
        if (pestanaActual == Pestana.ESCALADAS && !esPropietario()) {
            pestanaActual = Pestana.ACTIVAS
        }
        binding.tabEscaladas.visibility = if (esPropietario()) View.VISIBLE else View.GONE
        actualizarVisibilidadContadores()
        selectorAnimado?.seleccionar(
            when (pestanaActual) {
                Pestana.ACTIVAS -> binding.tabActivas
                Pestana.HISTORIAL -> binding.tabHistorial
                Pestana.ESCALADAS -> binding.tabEscaladas
            }
        )
        // El color del texto debe seguir la pestaña seleccionada, no quedar fijo en XML.
        val colorSeleccionado = androidx.core.content.ContextCompat.getColor(
            requireContext(),
            R.color.tab_text_selected
        )
        val colorNoSeleccionado = androidx.core.content.ContextCompat.getColor(
            requireContext(),
            R.color.tab_text_unselected
        )
        listOf(
            binding.tabActivas to (pestanaActual == Pestana.ACTIVAS),
            binding.tabHistorial to (pestanaActual == Pestana.HISTORIAL),
            binding.tabEscaladas to (pestanaActual == Pestana.ESCALADAS)
        ).forEach { (tab, seleccionada) ->
            for (i in 0 until tab.childCount) {
                (tab.getChildAt(i) as? TextView)?.let { texto ->
                    if (texto.id != R.id.tvBadgeActivas &&
                        texto.id != R.id.tvBadgeHistorial &&
                        texto.id != R.id.tvBadgeEscaladas
                    ) {
                        texto.setTextColor(if (seleccionada) colorSeleccionado else colorNoSeleccionado)
                    }
                }
            }
        }
        binding.tvTituloListaAlertas.text = when (pestanaActual) {
            Pestana.ACTIVAS -> "Alertas activas"
            Pestana.HISTORIAL -> "Historial de alertas"
            Pestana.ESCALADAS -> "Historial de escaladas"
        }
        actualizarTextoResumen()
    }

    private fun mostrarLista() {
        if (_binding == null) return
        entradaTarjetas.comenzar()
        contadoresEscalamiento.clear()
        binding.containerAlertas.removeAllViews()
        val filtradas = when (pestanaActual) {
            Pestana.ACTIVAS -> alertas.filter { !estaCerrada(it) }
            Pestana.HISTORIAL -> alertas.filter { estaCerrada(it) }
            Pestana.ESCALADAS -> if (esPropietario())
                alertas.filter { it.escalado_a_id != null } else emptyList()
        }
        val mostrarStock = pestanaActual == Pestana.ACTIVAS && alertasStock.isNotEmpty()
        if (filtradas.isEmpty() && !mostrarStock) {
            if (!listaPintada) return
            val (titulo, descripcion) = when (pestanaActual) {
                Pestana.ACTIVAS -> "No hay alertas activas" to "Las alertas pendientes de atención aparecerán aquí."
                Pestana.HISTORIAL -> "Aún no hay alertas cerradas" to "Aquí podrás consultar las alertas que se hayan resuelto."
                Pestana.ESCALADAS -> "Aún no hay alertas escaladas" to "Las alertas escaladas para seguimiento aparecerán aquí."
            }
            binding.containerAlertas.addView(
                EstadoVacio.crear(
                    binding.containerAlertas,
                    R.drawable.ic_nav_alertas,
                    titulo,
                    descripcion
                )
            )
            entradaTarjetas.mostrar(
                binding.containerAlertas.getChildAt(binding.containerAlertas.childCount - 1),
                "alertas:vacio:$pestanaActual"
            )
            return
        }
        if (mostrarStock) {
            alertasStock.forEach { insumo ->
                val tarjeta = crearTarjetaStockBajo(insumo)
                binding.containerAlertas.addView(tarjeta)
                entradaTarjetas.mostrar(tarjeta, "stock:${insumo.id}")
                binding.containerAlertas.addView(View(requireContext()).apply {
                    layoutParams = LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT, dp(8)
                    )
                })
            }
        }
        // No existe fecha_escalamiento en el API: no se presenta una fecha inventada.
        // Las escaladas se agrupan por creación, y las cerradas por resolución.
        val agruparPorCierre = pestanaActual == Pestana.HISTORIAL
        val ordenadas = filtradas.sortedWith(
            compareByDescending<AlertaResponse> {
                if (agruparPorCierre) it.fecha_cierre.orEmpty() else it.fecha_creacion.orEmpty()
            }.thenByDescending { it.fecha_creacion.orEmpty() }
        )
        var fechaAnterior: String? = null
        ordenadas.forEach { alerta ->
            val fechaAgrupacion =
                if (agruparPorCierre) alerta.fecha_cierre else alerta.fecha_creacion
            val fechaActual = if (agruparPorCierre && fechaAgrupacion.isNullOrBlank())
                "SIN FECHA DE CIERRE" else fechaEncabezado(fechaAgrupacion)
            if (fechaActual != fechaAnterior) {
                binding.containerAlertas.addView(
                    texto(
                        fechaActual,
                        13f,
                        "#52675C",
                        true,
                        18
                    ).apply {
                        setPadding(dp(4), dp(2), dp(4), dp(8))
                    })
                entradaTarjetas.mostrar(
                    binding.containerAlertas.getChildAt(binding.containerAlertas.childCount - 1),
                    "fecha:${pestanaActual}:$fechaActual",
                    true
                )
                fechaAnterior = fechaActual
            }
            val tarjeta = if (pestanaActual == Pestana.ESCALADAS) crearTarjetaEscalada(alerta)
            else crearTarjetaAlerta(alerta)
            binding.containerAlertas.addView(tarjeta)
            entradaTarjetas.mostrar(tarjeta, "alerta:${pestanaActual}:${alerta.id}")
            binding.containerAlertas.addView(View(requireContext()).apply {
                layoutParams =
                    LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(10))
            })
        }
    }

    private fun crearTarjetaEscalada(alerta: AlertaResponse): View {
        val critica = alerta.criticidad.equals("alta", true) ||
                alerta.criticidad.equals("critica", true)
        val tarjeta = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.VERTICAL
            background = resources.getDrawable(
                if (critica) R.drawable.bg_alert_card_critical else R.drawable.bg_alert_card_warning,
                null
            )
            elevation = dp(2).toFloat()
            setPadding(dp(14), dp(14), dp(14), dp(14))
        }
        val encabezado = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        encabezado.addView(
            texto(
                "●  ${alerta.galpon?.nombre ?: "Galpón ${alerta.galpon_id}"}",
                12f, "#111111", true
            ).apply {
                layoutParams =
                    LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            })
        encabezado.addView(crearBadgeEstadoAlerta(alerta.estado))
        tarjeta.addView(encabezado)
        agregarLote(tarjeta, alerta)
        tarjeta.addView(texto(etiquetaTipoAlerta(alerta.tipo), 16f, "#111111", true, 8))
        alerta.mensaje?.takeIf { it.isNotBlank() }?.let {
            tarjeta.addView(texto(it, 12f, "#111111", false, 6))
        }
        val historial = alerta.historialEscalamiento
        agregarColumnas(
            tarjeta, "Generada", fechaCompacta(alerta.fecha_creacion),
            "Escalada", fechaCompacta(historial?.fecha_escalamiento)
        )
        val panel = panelIndicadores(tarjeta)
        val tiempo =
            historial?.tiempo_escalamiento_min?.let { formatearDuracion(it) } ?: "No disponible"
        val respuesta = historial?.tiempo_respuesta_min?.let { formatearDuracion(it) }
            ?: if (historial != null && alerta.fecha_aceptacion == null && alerta.fecha_cierre == null) "Pendiente" else "No disponible"
        agregarColumnas(
            panel, "Tiempo de escalamiento", tiempo, "Tiempo de respuesta", respuesta,
            18f, "#24543D", if (respuesta == "Pendiente") "#A56B12" else "#24543D"
        )
        agregarSeparadorAccionCorrectiva(panel)
        val tipo = when (historial?.tipo_escalamiento) {
            "automatico" -> "Automático"
            "manual" -> "Manual"
            else -> "No disponible"
        }
        agregarColumnas(
            panel,
            "Tipo de escalamiento",
            tipo,
            "Hasta aceptación",
            calcularMinutosRespuesta(
                alerta.fecha_creacion,
                alerta.fecha_aceptacion
            )?.let { formatearDuracion(it) })
        val original = historial?.responsable_original?.takeIf { it.isNotBlank() }
        val actual = nombreResponsable(alerta)
        val destino =
            historial?.escalado_a?.nombre_completo?.takeIf { it.isNotBlank() } ?: nombreEscalado(
                alerta
            )
        agregarColumnas(
            tarjeta,
            "Responsable original",
            original ?: "No disponible",
            "Escalada a",
            destino ?: "No disponible"
        )
        if (actual != original && actual != "Sin asignar") {
            agregarColumnas(tarjeta, "Responsable actual", actual)
        }
        if (alerta.estado == "cerrada") {
            alerta.accion_correctiva?.takeIf { it.isNotBlank() }?.let {
                val accion = panelIndicadores(tarjeta)
                accion.addView(texto("Acción correctiva", 12f, "#111111", true))
                accion.addView(texto(it, 12f, "#111111", false, 4))
            }
        }
        return tarjeta
    }

    private fun calcularMinutosRespuesta(creacion: String?, aceptacion: String?): Long? {
        if (creacion.isNullOrBlank() || aceptacion.isNullOrBlank()) return null
        return try {
            val inicio = java.time.Instant.parse(creacion)
            val fin = java.time.Instant.parse(aceptacion)
            java.time.Duration.between(inicio, fin).toMinutes().takeIf { it >= 0 }
        } catch (_: Exception) {
            null
        }
    }

    private fun formatearDuracion(minutos: Long): String =
        if (minutos < 60) "$minutos min" else "${minutos / 60} h ${minutos % 60} min"

    // Esta tarjeta representa un estado actual del inventario, no una Alerta
    // de galpón. No presenta acciones de cerrar/escalar: esas rutas solo
    // aceptan IDs reales de la tabla alertas.
    private fun crearTarjetaStockBajo(insumo: InsumoResponse): View {
        val tarjeta = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.VERTICAL
            background = resources.getDrawable(R.drawable.bg_alert_card_critical, null)
            elevation = dp(2).toFloat()
            setPadding(dp(14), dp(14), dp(14), dp(14))
        }
        tarjeta.addView(texto("●  Bodega", 12f, "#5D6862", true))
        tarjeta.addView(texto("Stock bajo: ${insumo.nombre}", 16f, "#183C2E", true, 7))
        tarjeta.addView(
            texto(
                "Disponible: ${formatearValor(insumo.stock_actual ?: 0.0)} ${insumo.unidad_medida} · " +
                        "Mínimo: ${formatearValor(insumo.stock_minimo ?: 0.0)} ${insumo.unidad_medida}",
                12f, "#C62828", true, 5
            )
        )
        tarjeta.addView(
            texto(
                "Repón este insumo desde Bodega para resolver la alerta.",
                12f,
                "#78847E",
                false,
                4
            )
        )
        return tarjeta
    }

    private fun crearTarjetaAlerta(alerta: AlertaResponse): View {
        val critica =
            alerta.criticidad.equals("alta", true) || alerta.criticidad.equals("critica", true)
        val fondo =
            if (critica) R.drawable.bg_alert_card_critical else R.drawable.bg_alert_card_warning

        val card = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.VERTICAL
            background = resources.getDrawable(fondo, null)
            elevation = dp(2).toFloat()
            setPadding(dp(14), dp(14), dp(14), dp(14))
        }

        val fila = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        fila.addView(
            texto(
                "●  ${categoriaAlerta(alerta)}",
                12f,
                "#111111",
                true
            ).apply {
                layoutParams =
                    LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            }
        )
        fila.addView(crearBadgeEstadoAlerta(alerta.estado))
        card.addView(fila)
        agregarLote(card, alerta)

        val titulo = etiquetaTipoAlerta(alerta.tipo)
        card.addView(texto(titulo, 16f, "#111111", true, 7))
        alerta.mensaje?.takeIf { it.isNotBlank() }?.let {
            card.addView(texto(it, 12f, "#111111", false, 6))
        }
        agregarColumnas(
            card, "Generada", fechaCompacta(alerta.fecha_creacion),
            "Cerrada", alerta.fecha_cierre?.takeIf { it.isNotBlank() }?.let { fechaCompacta(it) })
        val valor = alerta.valor_detectado
        val umbral = alerta.valor_umbral
        val duracion = if (estaCerrada(alerta)) calcularMinutosRespuesta(
            alerta.fecha_creacion,
            alerta.fecha_cierre
        ) else null
        if (valor != null || umbral != null || duracion != null) {
            val panel = panelIndicadores(card)
            val unidad = when (alerta.sensor?.tipo?.lowercase(Locale.ROOT)) {
                "temperatura" -> " °C"
                "humedad" -> " %"
                else -> ""
            }
            if (valor != null || umbral != null) {
                agregarColumnas(
                    panel,
                    "Valor detectado",
                    valor?.let { formatearValor(it) + unidad } ?: "No disponible",
                    "Umbral",
                    umbral?.let { formatearValor(it) + unidad },
                    20f,
                    "#C62828",
                    "#24543D"
                )
            }
            val desviacion =
                if (valor != null && umbral != null && umbral != 0.0 && alerta.sensor_id != null && alerta.tipo != "sensor_sin_datos") {
                    String.format(
                        Locale("es", "CO"),
                        "%+.1f %%",
                        (valor - umbral) / kotlin.math.abs(umbral) * 100
                    )
                } else null
            if (desviacion != null || duracion != null) {
                if (valor != null || umbral != null) agregarSeparadorAccionCorrectiva(panel)
                if (desviacion != null) {
                    agregarColumnas(
                        panel, "Desviación", desviacion, "Tiempo hasta cierre",
                        duracion?.let { formatearDuracion(it) }, 16f, "#C62828", "#24543D"
                    )
                } else if (duracion != null) {
                    agregarColumnas(
                        panel,
                        "Tiempo hasta cierre",
                        formatearDuracion(duracion),
                        tamano = 16f,
                        color1 = "#24543D"
                    )
                }
            }
        }
        if (pestanaActual == Pestana.ACTIVAS &&
            alerta.estado.equals("abierta", true) && alerta.escalado_a_id == null &&
            alerta.fecha_aceptacion.isNullOrBlank()
        ) {
            agregarContadorEscalamiento(card, alerta)
        }
        agregarColumnas(
            card,
            "Responsable",
            nombreResponsable(alerta),
            "Escalada a",
            nombreEscalado(alerta)
        )

        if (alerta.estado.equals("cerrada", ignoreCase = true)) {
            alerta.accion_correctiva?.takeIf { it.isNotBlank() }?.let {
                val accion = panelIndicadores(card)
                accion.addView(texto("Acción correctiva", 12f, "#111111", true))
                accion.addView(texto(it, 12f, "#111111", false, 4))
            }
        } else {
            val confirmada = alerta.estado.equals("en_proceso", ignoreCase = true)
            val botones = LinearLayout(requireContext()).apply {
                orientation = LinearLayout.HORIZONTAL
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, dp(40)
                ).apply { topMargin = dp(10) }
            }
            val puedeEscalar = (activity as? MainActivity)?.obtenerRolActual() != UserRole.OPERARIO
            if (puedeEscalar) {
                val btnEscalar = MaterialButton(requireContext()).apply {
                    text = "Escalar"
                    isAllCaps = false
                    textSize = 13f
                    setTextColor(
                        androidx.core.content.ContextCompat.getColor(
                            context,
                            R.color.adaptive_text_6d4c1d
                        )
                    )
                    backgroundTintList = android.content.res.ColorStateList.valueOf(
                        ColoresAdaptativos.superficie(
                            requireContext(),
                            "#FFF0D8"
                        )
                    )
                    cornerRadius = dp(9)
                    minWidth = 0
                    minHeight = 0
                    insetTop = 0
                    insetBottom = 0
                    layoutParams = LinearLayout.LayoutParams(0, dp(40), 1f)
                    setOnClickListener { mostrarDialogEscalar(alerta) }
                }
                botones.addView(btnEscalar)
                botones.addView(View(requireContext()).apply {
                    layoutParams = LinearLayout.LayoutParams(dp(8), 1)
                })
            }
            val btnAccion = MaterialButton(requireContext()).apply {
                text = if (confirmada) "Cerrar alerta" else "Confirmar lectura"
                isAllCaps = false
                textSize = 13f
                setTextColor(Color.WHITE)
                backgroundTintList =
                    android.content.res.ColorStateList.valueOf(Color.parseColor("#10A86B"))
                cornerRadius = dp(9)
                minWidth = 0
                minHeight = 0
                insetTop = 0
                insetBottom = 0
                layoutParams = LinearLayout.LayoutParams(0, dp(40), 1f)
                setOnClickListener {
                    if (confirmada) mostrarDialogCerrar(alerta)
                    else confirmarLectura(alerta, this)
                }
            }
            botones.addView(btnAccion)
            card.addView(botones)

        }

        return card
    }

    private fun agregarContadorEscalamiento(card: LinearLayout, alerta: AlertaResponse) {
        val creacion = try {
            java.time.Instant.parse(alerta.fecha_creacion ?: return).toEpochMilli()
        } catch (_: Exception) {
            return
        }
        val criticidad = java.text.Normalizer.normalize(
            alerta.criticidad.trim().lowercase(Locale.ROOT),
            java.text.Normalizer.Form.NFD
        ).replace(Regex("\\p{M}+"), "")
        val grave = criticidad in setOf("alta", "critica")
        val panel = LinearLayout(requireContext()).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), dp(10), dp(12), dp(10))
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(9) }
        }
        val iconoReloj = object : android.graphics.drawable.Drawable() {
            private val pincel =
                android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG).apply {
                    style = android.graphics.Paint.Style.STROKE
                    strokeCap = android.graphics.Paint.Cap.ROUND
                    strokeJoin = android.graphics.Paint.Join.ROUND
                }

            override fun draw(canvas: android.graphics.Canvas) {
                val lado = minOf(bounds.width(), bounds.height()).toFloat()
                val x = bounds.exactCenterX()
                val y = bounds.exactCenterY()
                pincel.strokeWidth = lado * 0.09f
                canvas.drawCircle(x, y, lado * 0.39f, pincel)
                canvas.drawLine(x, y, x, y - lado * 0.23f, pincel)
                canvas.drawLine(x, y, x + lado * 0.17f, y + lado * 0.10f, pincel)
            }

            override fun setTint(tintColor: Int) {
                pincel.color = tintColor
                invalidateSelf()
            }

            override fun setAlpha(alpha: Int) {
                pincel.alpha = alpha; invalidateSelf()
            }

            override fun setColorFilter(colorFilter: android.graphics.ColorFilter?) {
                pincel.colorFilter = colorFilter
                invalidateSelf()
            }

            override fun getOpacity(): Int = android.graphics.PixelFormat.TRANSLUCENT
        }.apply { setBounds(0, 0, dp(17), dp(17)) }
        val encabezado = texto("Escalamiento automático", 12f, "#795019", true).apply {
            gravity = Gravity.CENTER_VERTICAL
            setCompoundDrawablesRelative(iconoReloj, null, null, null)
            compoundDrawablePadding = dp(6)
        }
        val reloj = texto("", 24f, "#795019", true, 3).apply {
            typeface = Typeface.create("sans-serif-medium", Typeface.BOLD)
        }
        val barra =
            ProgressBar(requireContext(), null, android.R.attr.progressBarStyleHorizontal).apply {
                max = 1000
                layoutParams = LinearLayout.LayoutParams(-1, dp(6)).apply { topMargin = dp(6) }
            }
        val detalle = texto("", 11f, "#795019", false, 6)
        panel.addView(encabezado)
        panel.addView(reloj)
        panel.addView(barra)
        panel.addView(detalle)
        card.addView(panel)
        val actualizar: () -> Unit = {
            val limite = (if (grave) limiteCriticaMin else limiteGeneralMin) * 60_000L
            val transcurrido = (System.currentTimeMillis() - creacion).coerceAtLeast(0L)
            val restante = (limite - transcurrido).coerceAtLeast(0L)
            val segundos = (restante + 999L) / 1000L
            val urgente = restante < 60_000L
            val advertencia = restante < 300_000L
            val color = when {
                urgente -> colorTarjeta("#B3261E", "#FFB4AB")
                advertencia -> colorTarjeta("#A65C10", "#F4D09A")
                else -> colorTarjeta("#24543D", "#A6DBB5")
            }
            panel.background = roundedBackground(
                when {
                    urgente -> colorTarjeta("#FDE8E7", "#452B29")
                    advertencia -> colorTarjeta("#FFF0D8", "#392F20")
                    else -> colorTarjeta("#F0F5F1", "#293D31")
                }, color, 12
            )
            encabezado.setTextColor(color)
            iconoReloj.setTint(color)
            reloj.setTextColor(color)
            detalle.setTextColor(color)
            reloj.text = String.format(Locale.ROOT, "%02d:%02d", segundos / 60, segundos % 60)
            barra.progressTintList = android.content.res.ColorStateList.valueOf(color)
            barra.progressBackgroundTintList = android.content.res.ColorStateList.valueOf(
                colorTarjeta("#DCE7DF", "#43584A")
            )
            barra.progress = (transcurrido.coerceAtMost(limite).toDouble() / limite * 1000).toInt()
            detalle.text = when {
                restante == 0L && limitesConfirmados -> "Pendiente de escalamiento por el servidor."
                restante == 0L -> "Tiempo estimado agotado. Esperando confirmación del servidor."
                limitesConfirmados -> "Tiempo restante para confirmar lectura."
                else -> "Tiempo estimado para confirmar lectura."
            }
        }
        contadoresEscalamiento.add(actualizar)
        actualizar()
    }

    // Componentes compartidos por las tres pestañas; las columnas se apilan
    // en pantallas estrechas o cuando el usuario aumenta el tamaño de fuente.
    private fun agregarColumnas(
        padre: LinearLayout, etiqueta1: String, valor1: String,
        etiqueta2: String = "", valor2: String? = null,
        tamano: Float = 13f, color1: String = "#111111", color2: String = "#111111"
    ) {
        val vertical =
            resources.configuration.screenWidthDp < 340 || resources.configuration.fontScale > 1.2f
        val fila = LinearLayout(requireContext()).apply {
            orientation = if (vertical) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(8) }
            gravity = Gravity.TOP
        }

        fun columna(etiqueta: String, valor: String, color: String, segunda: Boolean) {
            val bloque = LinearLayout(requireContext()).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams = if (vertical || valor2 == null) LinearLayout.LayoutParams(-1, -2)
                else LinearLayout.LayoutParams(0, -2, 1f)
                if (segunda) {
                    if (vertical) setPadding(0, dp(8), 0, 0) else setPadding(dp(8), 0, 0, 0)
                }
            }
            bloque.addView(texto(etiqueta, 11f, "#5D6862", false))
            bloque.addView(texto(valor, tamano, color, true, 2).apply {
                if (color == "#24543D") setTextColor(colorTarjeta(color, "#A6DBB5"))
            })
            fila.addView(bloque)
        }
        columna(etiqueta1, valor1, color1, false)
        valor2?.let { columna(etiqueta2, it, color2, true) }
        padre.addView(fila)
    }

    private fun panelIndicadores(padre: LinearLayout): LinearLayout =
        LinearLayout(requireContext()).apply {
            orientation = LinearLayout.VERTICAL
            background = roundedBackground(
                colorTarjeta("#F0F5F1", "#293D31"),
                colorTarjeta("#DCE7DF", "#43584A"), 12
            )
            setPadding(dp(12), dp(8), dp(12), dp(12))
            layoutParams = LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(9) }
            padre.addView(this)
        }

    private fun fechaCompacta(fecha: String?): String = fecha?.takeIf { it.isNotBlank() }
        ?.let { formatearFechaAlerta(it) } ?: "No disponible"

    private fun nombreResponsable(alerta: AlertaResponse): String =
        alerta.responsable?.nombre_completo?.takeIf { it.isNotBlank() }
            ?: alerta.responsable_id?.let { "Usuario #$it" } ?: "Sin asignar"

    private fun nombreEscalado(alerta: AlertaResponse): String? =
        alerta.escalado_a?.nombre_completo?.takeIf { it.isNotBlank() }
            ?: alerta.escalado_a_id?.let { "Usuario #$it" }

    private fun agregarSeparadorAccionCorrectiva(card: LinearLayout) {
        card.addView(View(requireContext()).apply {
            setBackgroundColor(ColoresAdaptativos.texto(requireContext(), "#5D6862"))
            alpha = 0.25f
            layoutParams = LinearLayout.LayoutParams(-1, dp(1)).apply {
                topMargin = dp(12)
                bottomMargin = dp(9)
            }
        })
    }

    private fun agregarLote(card: LinearLayout, alerta: AlertaResponse) {
        alerta.lote_id?.let { id ->
            val codigo =
                alerta.lote?.codigo ?: lotesActivos.firstOrNull { it.id == id }?.codigo ?: "#$id"
            card.addView(texto("Lote: $codigo", 12f, "#5D6862", false))
        }
    }

    private fun agregarTrazabilidad(card: LinearLayout, alerta: AlertaResponse) {
        fun fila(contenido: String) {
            card.addView(texto(contenido, 12f, "#5D6862", false, 5).apply {
                typeface = Typeface.create("sans-serif", Typeface.NORMAL)
                val icono = androidx.core.content.ContextCompat.getDrawable(
                    context,
                    R.drawable.ic_person_outline
                )?.mutate()
                icono?.setBounds(0, 0, dp(16), dp(16))
                icono?.setTint(currentTextColor)
                setCompoundDrawablesRelative(icono, null, null, null)
                compoundDrawablePadding = dp(6)
            })
        }

        val responsable = alerta.responsable?.nombre_completo?.takeIf { it.isNotBlank() }
        fila("Responsable: ${responsable ?: alerta.responsable_id?.let { "Usuario #$it" } ?: "Sin asignar"}")
        val escalado = alerta.escalado_a?.nombre_completo?.takeIf { it.isNotBlank() }
        if (escalado != null || alerta.escalado_a_id != null) {
            fila("Escalada a: ${escalado ?: "Usuario #${alerta.escalado_a_id}"}")
        }
    }

    private fun fechaEncabezado(fecha: String?): String {
        if (fecha.isNullOrBlank()) return "SIN FECHA"
        return try {
            val dia = java.time.Instant.parse(fecha)
                .atZone(java.time.ZoneId.systemDefault()).toLocalDate()
            java.time.format.DateTimeFormatter.ofPattern(
                "EEEE, d 'de' MMMM 'de' yyyy",
                Locale("es", "CO")
            )
                .format(dia).replaceFirstChar { it.uppercase() }
        } catch (_: Exception) {
            fecha.take(10)
        }
    }

    private fun formatearFechaAlerta(fecha: String): String {
        return try {
            val instante = java.time.Instant.parse(fecha)
            val formato = java.time.format.DateTimeFormatter.ofPattern(
                "dd/MM/yyyy HH:mm",
                Locale.getDefault()
            )
            formato.withZone(java.time.ZoneId.systemDefault()).format(instante)
        } catch (_: Exception) {
            fecha.take(16).replace('T', ' ')
        }
    }

    private fun confirmarLectura(alerta: AlertaResponse, boton: MaterialButton) {
        boton.isEnabled = false
        boton.text = "Confirmando…"
        viewLifecycleOwner.lifecycleScope.launch {
            try {
                val respuesta = RetrofitClient.api.aceptarAlerta(alerta.id)
                if (!respuesta.isSuccessful) {
                    throw IllegalStateException("El servidor respondió HTTP ${respuesta.code()}")
                }
                val confirmada = respuesta.body()
                    ?: throw IllegalStateException("El servidor no devolvió la alerta confirmada")
                if (!confirmada.estado.equals("en_proceso", ignoreCase = true)) {
                    throw IllegalStateException("El servidor no confirmó la lectura")
                }
                alertas = alertas.map { if (it.id == alerta.id) confirmada else it }
                if (_binding != null) {
                    actualizarResumen()
                    mostrarLista()
                    cargarAlertas(silenciosa = true, forzar = true)
                }
                if (isAdded) Toast.makeText(
                    requireContext(),
                    "Lectura confirmada. Ya puedes cerrar la alerta.",
                    Toast.LENGTH_SHORT
                ).show()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (isAdded) Toast.makeText(
                    requireContext(),
                    "No se pudo confirmar: ${e.message}",
                    Toast.LENGTH_LONG
                ).show()
            } finally {
                boton.isEnabled = true
                boton.text = "Confirmar lectura"
            }
        }
    }

    private fun categoriaAlerta(alerta: AlertaResponse): String {
        val tipo = alerta.tipo.lowercase(Locale.ROOT)
        return when {
            tipo.contains("mortalidad") -> "Mortalidad"
            tipo.contains("agua") || tipo.contains("consumo") -> "Consumo"
            tipo.contains("peso") -> "Pesajes"
            tipo.contains("vision") || tipo.contains("visión") -> "Visión artificial"
            alerta.sensor_id != null || tipo == "sensor_sin_datos" -> "Sensores"
            else -> "Alertas"
        }
    }

    private fun etiquetaTipoAlerta(tipo: String): String {
        return when (tipo.trim().lowercase(Locale.ROOT)) {
            "sensor_sin_datos" -> "Sensor sin datos"
            "desvio_peso" -> "Desvío de peso"
            "temperatura_alta" -> "Temperatura alta"
            "temperatura_baja" -> "Temperatura baja"
            "humedad_alta" -> "Humedad alta"
            "humedad_baja" -> "Humedad baja"
            "co2_alto", "co₂_alto" -> "CO₂ alto"
            "amoniaco_alto", "amoníaco_alto", "nh3_alto" -> "Amoníaco alto"
            else -> tipo.replace('_', ' ').replaceFirstChar {
                if (it.isLowerCase()) it.titlecase(Locale.getDefault()) else it.toString()
            }
        }
    }

    private fun colorTarjeta(claro: String, oscuro: String): Int {
        val modo =
            resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK
        return Color.parseColor(if (modo == android.content.res.Configuration.UI_MODE_NIGHT_YES) oscuro else claro)
    }

    private fun crearBadgeEstadoAlerta(estado: String): TextView {
        val normalizado = estado.trim().lowercase(Locale.ROOT)
        val cerrado = normalizado == "cerrada"
        val proceso = normalizado == "en_proceso"
        val fondo = when {
            cerrado -> colorTarjeta("#E2F2E8", "#294D38")
            proceso -> colorTarjeta("#FFF0D8", "#554120")
            else -> colorTarjeta("#FDE8E7", "#552620")
        }
        val color = when {
            cerrado -> colorTarjeta("#1F5C42", "#A6DBB5")
            proceso -> colorTarjeta("#795019", "#F4D09A")
            else -> colorTarjeta("#C62828", "#FFB4AB")
        }
        return TextView(requireContext()).apply {
            text = if (cerrado) "Cerrada" else if (proceso) "En proceso" else "Abierta"
            setTextColor(color)
            textSize = 12f
            setTypeface(typeface, Typeface.BOLD)
            gravity = Gravity.CENTER
            setPadding(dp(10), dp(5), dp(10), dp(5))
            background = roundedBackground(fondo, Color.TRANSPARENT, 20)
        }
    }

    private fun mostrarDialogCerrar(alerta: AlertaResponse) {
        val context = requireContext()
        val formulario =
            com.project.avisensandroid.databinding.DialogCerrarAlertaBinding.inflate(layoutInflater)
        val tarjeta = formulario.root
        val input = formulario.alertaAccionCorrectiva
        val botonCancelar = formulario.alertaCancelar
        val botonConfirmar = formulario.alertaConfirmar

        val dialog = Dialog(context)
        dialog.setContentView(tarjeta)
        dialog.setCancelable(true)
        dialog.setCanceledOnTouchOutside(false)
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setDimAmount(0.35f)
        }
        dialog.show()
        val dialogWidth = (resources.displayMetrics.widthPixels - dp(32)).coerceAtMost(dp(440))
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            setLayout(dialogWidth, WindowManager.LayoutParams.WRAP_CONTENT)
        }

        botonCancelar.setOnClickListener { dialog.dismiss() }
        botonConfirmar.setOnClickListener {
            val accion = input.text?.toString()?.trim().orEmpty()
            if (accion.isBlank()) {
                input.error = "Describe la acción correctiva para continuar"
                input.requestFocus()
                return@setOnClickListener
            }
            input.error = null
            ejecutarCerrar(alerta, accion, dialog, botonConfirmar)
        }
    }

    private fun ejecutarCerrar(
        alerta: AlertaResponse,
        accion: String,
        dialog: Dialog,
        botonConfirmar: Button
    ) {
        botonConfirmar.isEnabled = false
        botonConfirmar.text = "Cerrando…"

        viewLifecycleOwner.lifecycleScope.launch {
            try {
                val response = RetrofitClient.api.cerrarAlerta(
                    alerta.id,
                    CerrarAlertaRequest(accion_correctiva = accion)
                )
                if (!response.isSuccessful) {
                    val detalleServidor = try {
                        response.errorBody()?.string()?.take(240)
                    } catch (_: Exception) {
                        null
                    }
                    throw IllegalStateException(
                        detalleServidor?.takeIf { it.isNotBlank() }
                            ?: "El servidor respondió HTTP ${response.code()}."
                    )
                }

                val respuestaActualizada = response.body()
                if (respuestaActualizada != null &&
                    !respuestaActualizada.estado.equals("cerrada", ignoreCase = true)
                ) {
                    throw IllegalStateException(
                        "El servidor no confirmó el estado de alerta cerrada."
                    )
                }

                val alertaCerrada = respuestaActualizada
                    ?: alerta.copy(estado = "cerrada", accion_correctiva = accion)
                alertas = alertas.map { actual ->
                    if (actual.id == alerta.id) alertaCerrada else actual
                }

                if (dialog.isShowing) dialog.dismiss()
                if (_binding != null) {
                    // Conservar la pestaña actual: las escaladas cerradas siguen visibles.
                    actualizarResumen()
                    pintarTabs()
                    mostrarLista()
                    // Sincronizar nuevamente con el servidor después del cierre.
                    cargarAlertas(silenciosa = true, forzar = true)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                if (dialog.isShowing) {
                    botonConfirmar.isEnabled = true
                    botonConfirmar.text = "Confirmar cierre"
                }
                if (isAdded) {
                    Toast.makeText(
                        requireContext(),
                        "No se pudo cerrar la alerta: ${e.message ?: "error de conexión"}",
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
    }

    private fun mostrarDialogEscalar(alerta: AlertaResponse) {
        val contexto = requireContext()
        val formulario =
            com.project.avisensandroid.databinding.DialogEscalarAlertaBinding.inflate(layoutInflater)
        val dialog = Dialog(contexto)
        dialog.setContentView(formulario.root)
        dialog.setCancelable(true)
        dialog.setCanceledOnTouchOutside(false)
        dialog.window?.apply {
            setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
            addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND)
            setDimAmount(0.35f)
        }
        dialog.show()
        dialog.window?.setLayout(
            (resources.displayMetrics.widthPixels - dp(32)).coerceAtMost(dp(440)),
            WindowManager.LayoutParams.WRAP_CONTENT
        )
        formulario.alertaCancelar.setOnClickListener { dialog.dismiss() }

        var datos = emptyList<UsuarioGestionResponse>()
        val opciones = mutableListOf("Selecciona un operario")
        val adapter = ArrayAdapter(contexto, R.layout.spinner_item, opciones)
        adapter.setDropDownViewResource(R.layout.spinner_dropdown_item)
        val lista = formulario.alertaUsuarios
        lista.adapter = adapter
        lista.isEnabled = false
        formulario.alertaConfirmar.isEnabled = false
        lista.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onItemSelected(
                parent: android.widget.AdapterView<*>?,
                view: View?,
                position: Int,
                id: Long
            ) {
                formulario.alertaConfirmar.isEnabled = lista.isEnabled && position in 1..datos.size
            }

            override fun onNothingSelected(parent: android.widget.AdapterView<*>?) {
                formulario.alertaConfirmar.isEnabled = false
            }
        }
        fun estado(mensaje: String) {
            datos = emptyList()
            lista.isEnabled = false
            lista.visibility = View.GONE
            formulario.alertaConfirmar.visibility = View.GONE
            formulario.alertaConfirmar.isEnabled = false
            formulario.alertaEstado.text = mensaje
            formulario.alertaEstado.visibility = View.VISIBLE
        }

        fun pintar(items: List<UsuarioGestionResponse>) {
            if (items.isEmpty()) {
                estado("No hay operarios disponibles")
                return
            }
            datos = items
            opciones.clear()
            opciones.add("Selecciona un operario")
            opciones.addAll(items.map { it.nombre_completo })
            adapter.notifyDataSetChanged()
            lista.setSelection(0)
            formulario.alertaEstado.text = "Selecciona el operario responsable"
            lista.visibility = View.VISIBLE
            lista.isEnabled = true
            formulario.alertaConfirmar.visibility = View.VISIBLE
            formulario.alertaConfirmar.isEnabled = false
        }
        formulario.alertaConfirmar.setOnClickListener {
            val item = datos.getOrNull(lista.selectedItemPosition - 1) ?: return@setOnClickListener
            formulario.alertaConfirmar.isEnabled = false
            formulario.alertaCancelar.isEnabled = false
            lista.isEnabled = false
            dialog.setCancelable(false)
            viewLifecycleOwner.lifecycleScope.launch {
                try {
                    val response = RetrofitClient.api.escalarAlerta(alerta.id, item.id)
                    check(response.isSuccessful) { "Código ${response.code()}" }
                    dialog.dismiss()
                    cargarAlertas(silenciosa = true, forzar = true)
                } catch (e: CancellationException) {
                    dialog.dismiss()
                    throw e
                } catch (e: Exception) {
                    if (dialog.isShowing) {
                        dialog.setCancelable(true)
                        lista.isEnabled = true
                        formulario.alertaCancelar.isEnabled = true
                        formulario.alertaConfirmar.isEnabled = true
                        Toast.makeText(
                            contexto,
                            "No se pudo escalar la alerta: ${e.message}",
                            Toast.LENGTH_LONG
                        ).show()
                    }
                }
            }
        }
        val carga = viewLifecycleOwner.lifecycleScope.launch {
            try {
                val r = RetrofitClient.api.listarUsuarios(page = 1, limit = 100)
                check(r.isSuccessful) { "Código ${r.code()}" }
                if (dialog.isShowing) pintar(r.body()?.data.orEmpty().filter {
                    it.activo && it.rol.nombre.equals("OPERARIO", ignoreCase = true)
                })
            } catch (e: CancellationException) {
                dialog.dismiss()
                throw e
            } catch (_: Exception) {
                if (dialog.isShowing) estado("No se pudo cargar los operarios")
            }
        }
        dialog.setOnDismissListener { carga.cancel() }
    }

    private fun ejecutarEscalar(alertaId: Int, usuarioId: Int) {
        viewLifecycleOwner.lifecycleScope.launch {
            try {
                val response = RetrofitClient.api.escalarAlerta(alertaId, usuarioId)
                if (!response.isSuccessful) throw IllegalStateException("Código ${response.code()}")
                cargarAlertas(silenciosa = true, forzar = true)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Toast.makeText(
                    requireContext(),
                    "No se pudo escalar la alerta: ${e.message}",
                    Toast.LENGTH_LONG
                ).show()
            }
        }
    }

    private fun texto(
        contenido: String,
        tamano: Float,
        color: String,
        negrita: Boolean,
        marginTop: Int = 0
    ): TextView = TextView(requireContext()).apply {
        text = contenido
        textSize = if (tamano < 16f) tamano + 1f else tamano
        typeface =
            android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
        setTextColor(ColoresAdaptativos.texto(requireContext(), color))
        if (negrita) setTypeface(typeface, Typeface.BOLD)
        layoutParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ).apply { topMargin = dp(marginTop) }
    }

    private fun roundedBackground(
        fillColor: Int,
        strokeColor: Int,
        radiusDp: Int
    ): GradientDrawable =
        GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            setColor(fillColor)
            cornerRadius = dp(radiusDp).toFloat()
            if (strokeColor != Color.TRANSPARENT) setStroke(dp(1), strokeColor)
        }

    private fun formatearValor(valor: Double): String {
        return if (valor % 1.0 == 0.0) valor.toInt().toString() else String.format(
            Locale.US,
            "%.1f",
            valor
        )
    }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()

    override fun onDestroyView() {
        contadoresEscalamiento.clear()
        selectorAnimado = null
        super.onDestroyView()
        _binding = null
    }
}