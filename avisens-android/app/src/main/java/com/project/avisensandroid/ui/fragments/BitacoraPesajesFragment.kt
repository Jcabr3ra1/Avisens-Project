package com.project.avisensandroid.ui.fragments

import com.project.avisensandroid.ui.estiloCancelar

import android.app.DatePickerDialog
import android.os.Bundle
import android.os.SystemClock
import android.view.*
import android.widget.*
import androidx.appcompat.app.AlertDialog
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import com.google.gson.Gson
import com.project.avisensandroid.R
import com.project.avisensandroid.controller.*
import com.project.avisensandroid.databinding.Po09BitacoraPesajesOpBinding
import com.project.avisensandroid.databinding.R09RegistrarPesajeBinding
import com.project.avisensandroid.databinding.ItemPesajeBinding
import com.project.avisensandroid.model.*
import com.project.avisensandroid.ui.MainActivity
import kotlinx.coroutines.*
import retrofit2.Response
import java.text.SimpleDateFormat
import java.util.*
import kotlin.math.abs

class BitacoraPesajesFragment : BaseBottomNavFragment() {
    private var _binding: Po09BitacoraPesajesOpBinding? = null
    private val b get() = _binding!!
    private var lote: LoteResponse? = null
    private var opcionesLote = emptyList<LoteResponse>()
    private var todosLotes = emptyList<LoteResponse>()
    private var curvasPorLote = emptyMap<Int, List<PuntoPesoObjetivo>>()
    private var curva = emptyList<PuntoPesoObjetivo>()
    private var pesajes = emptyList<PesajeResponse>()
    private var carga: Job? = null
    private var firma = ""
    private var filtro = 0
    private var busqueda = ""
    private var desde: String? = null
    private var hasta: String? = null
    private val anim = AnimacionesTarjetas()
    private val clavesAnimadas = mutableSetOf<String>()
    private var animacionHasta = 0L

    private fun animarRegistro(vista: View, clave: String, texto: Boolean = false) {
        if (vista.visibility == View.VISIBLE && clavesAnimadas.add(clave)) {
            // El retraso máximo de AnimacionesTarjetas es 640 ms, más 900 ms.
            animacionHasta = SystemClock.uptimeMillis() + 1540L
        }
        anim.mostrar(vista, clave, texto)
    }

    private val activityMain get() = requireActivity() as MainActivity
    private fun formato() = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("UTC"); isLenient = false
    }

    private fun hoy() = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
        timeZone = TimeZone.getTimeZone("America/Bogota")
    }.format(Date())

    private fun fechaAnterior(dias: Int): String {
        val calendario = Calendar.getInstance(TimeZone.getTimeZone("America/Bogota"))
        calendario.add(Calendar.DAY_OF_YEAR, -dias)
        return SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = calendario.timeZone
        }.format(calendario.time)
    }

    private fun dia(l: LoteResponse, fecha: String): Int =
        ((formato().parse(fecha.take(10))!!.time - formato().parse(l.fecha_ingreso.take(10))!!.time) / 86400000L).toInt() + 1

    private fun objetivo(l: LoteResponse, fecha: String): Double? {
        val d = dia(l, fecha)
        val puntos = curvasPorLote[l.id].orEmpty()
        val validos = puntos.filter { it.peso_esperado_g != null }
        if (validos.isEmpty() || d !in validos.first().dia..validos.last().dia) return null
        return puntos.lastOrNull { it.dia <= d }?.peso_esperado_g?.takeIf { it > 0 }
    }

    private fun desvio(p: Double, o: Double?) = o?.takeIf { it > 0 }?.let { (p - it) / it * 100 }
    private fun numero(n: Double) = String.format(Locale("es", "CO"), "%,.1f", n)
    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        state: Bundle?
    ): View {
        _binding = Po09BitacoraPesajesOpBinding.inflate(inflater, container, false); return b.root
    }

    override fun onViewCreated(view: View, state: Bundle?) {
        aplicarFuente(view)
        configurarBottomNav(R.id.nav_bitacora)
        anim.reiniciar(); clavesAnimadas.clear(); animacionHasta = 0L; firma = ""
        animarBuscadorBitacora(b.edtBuscarPeso.parent as View)
        animarPestanaBitacora(b.tabsBitacora, 2)
        b.tabM.setOnClickListener { abrirPestanaBitacora(BitacoraFragment(), 2) }
        b.tabE.setOnClickListener { abrirPestanaBitacora(BitacoraEnfermoFragment(), 2) }
        b.tabC.setOnClickListener { abrirPestanaBitacora(BitacoraConsumoFragment(), 2) }
        b.edtBuscarPeso.addTextChangedListener(object : android.text.TextWatcher {
            override fun beforeTextChanged(s: CharSequence?, start: Int, count: Int, after: Int) =
                Unit

            override fun onTextChanged(s: CharSequence?, start: Int, before: Int, count: Int) {
                busqueda = s?.toString()?.trim().orEmpty(); firma = ""; pintar()
            }

            override fun afterTextChanged(s: android.text.Editable?) = Unit
        })
        b.filtroPeso.setOnClickListener {
            b.panelFiltrosPeso.visibility =
                if (b.panelFiltrosPeso.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        }
        b.spinnerFechaPeso.adapter = FiltroSpinnerAdapter(
            requireContext(),
            listOf(
                "Todas las fechas",
                "Hoy",
                "Ayer",
                "Últimos 7 días",
                "Últimos 30 días",
                "Personalizado"
            )
        )
        b.spinnerDesvioPeso.adapter = FiltroSpinnerAdapter(
            requireContext(),
            listOf("Todos", "Fuera de rango", "En rango")
        )
        b.btnAplicarPeso.setOnClickListener {
            fun aplicar(inicio: String?, fin: String?) {
                filtro = b.spinnerDesvioPeso.selectedItemPosition
                desde = inicio; hasta = fin; firma = ""; pintar()
                b.panelFiltrosPeso.visibility = View.GONE
                b.filtroPeso.contentDescription =
                    if (filtro != 0 || desde != null) "Filtros activos" else "Filtros"
                b.filtroPeso.alpha = if (filtro != 0 || desde != null) 0.65f else 1f
            }
            when (b.spinnerFechaPeso.selectedItemPosition) {
                1 -> aplicar(hoy(), hoy())
                2 -> aplicar(fechaAnterior(1), fechaAnterior(1))
                3 -> aplicar(fechaAnterior(6), hoy())
                4 -> aplicar(fechaAnterior(29), hoy())
                5 -> elegirFecha { inicio ->
                    elegirFecha { fin ->
                        aplicar(
                            minOf(inicio, fin),
                            maxOf(inicio, fin)
                        )
                    }
                }

                else -> aplicar(null, null)
            }
        }
        b.registrarPeso.setOnClickListener { formulario() }
        b.registrarPeso.isEnabled = false
        Hu56OfflineQueue.programar(requireContext())
        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.RESUMED) {
                var cola = ""
                var ciclos = 0
                while (true) {
                    val actual = Hu56OfflineQueue.registros(requireContext())
                        .filter { it.optString("tipo") == "pesaje" }.toString()
                    if (cola != actual || ciclos % 10 == 0) {
                        val cambioCola = cola != actual
                        cola = actual; actualizarSilenciosamente(forzar = cambioCola)
                    }
                    ciclos++
                    delay(1500)
                }
            }
        }
        actualizarSilenciosamente()
    }

    override fun onResume() {
        super.onResume(); actualizarSilenciosamente()
    }

    private suspend fun <T> paginas(f: suspend (Int) -> Response<PaginatedResponse<T>>): List<T> {
        val lista = mutableListOf<T>();
        var p = 1
        do {
            val r = f(p); check(r.isSuccessful) { "HTTP ${r.code()}" };
            val cuerpo = requireNotNull(r.body()); lista.addAll(cuerpo.data); p++
        } while (p <= cuerpo.meta.totalPages)
        return lista
    }

    fun actualizarSilenciosamente(forzar: Boolean = false) {
        if (_binding == null || (!forzar && carga?.isActive == true)) return
        if (forzar) carga?.cancel()
        carga = viewLifecycleOwner.lifecycleScope.launch {
            val galpon = activityMain.obtenerGalponSeleccionadoId()
            if (galpon == null) {
                lote = null; todosLotes = emptyList(); opcionesLote = emptyList(); curvasPorLote =
                    emptyMap(); curva = emptyList(); pesajes = emptyList(); pintar(); return@launch
            }
            suspend fun cargar(cache: Boolean) {
                val api = if (cache) RetrofitClient.apiCache else RetrofitClient.api
                val todos =
                    paginas { api.listarLotesCompletos(it, 100) }.filter { it.galpon.id == galpon }
                        .distinctBy { it.id }
                val activos = todos.filter { it.estado.equals("activo", true) }
                val l = activos.firstOrNull()
                val datos = paginas {
                    api.listarPesajes(
                        it,
                        100
                    )
                }.filter { p -> todos.any { it.id == p.lote_id } }
                val curvas = todos.groupBy {
                    (it.marca_alimento?.lowercase(Locale.ROOT) ?: "italcol") to (it.sexo?.lowercase(
                        Locale.ROOT
                    ) ?: "mixto")
                }.flatMap { (clave, grupo) ->
                    val puntos = try {
                        paginas {
                            api.curvaObjetivo(
                                clave.first,
                                clave.second,
                                it,
                                100
                            )
                        }.sortedBy { it.dia }
                    } catch (e: CancellationException) {
                        throw e
                    } catch (_: Exception) {
                        emptyList()
                    }
                    grupo.map { it.id to puntos }
                }.toMap()
                if (activityMain.obtenerGalponSeleccionadoId() != galpon) return
                // No destruir las tarjetas mientras termina su aparición inicial.
                // Las consultas continúan normalmente; solo se difiere el repintado.
                while (animacionHasta > SystemClock.uptimeMillis()) {
                    delay((animacionHasta - SystemClock.uptimeMillis()).coerceAtLeast(1L))
                }
                if (_binding == null || activityMain.obtenerGalponSeleccionadoId() != galpon) return
                todosLotes = todos; opcionesLote = activos; curvasPorLote = curvas; lote =
                    l; pesajes = datos; pintar()
                b.estadoPesaje.text = ""
                b.estadoPesaje.visibility = View.GONE
            }
            if (lote == null) try {
                cargar(true)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
            }
            if (!OfflineCache.hayInternet(requireContext())) return@launch
            try {
                cargar(false)
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                if (lote == null) {
                    b.estadoPesaje.text =
                        "No se pudieron actualizar los pesajes"; b.estadoPesaje.visibility =
                        View.VISIBLE
                }
            }
        }
    }

    private fun elegirFecha(resultado: (String) -> Unit) {
        val c = Calendar.getInstance()
        DatePickerDialog(
            requireContext(),
            { _, y, m, d -> resultado(String.format(Locale.US, "%04d-%02d-%02d", y, m + 1, d)) },
            c.get(Calendar.YEAR),
            c.get(Calendar.MONTH),
            c.get(Calendar.DAY_OF_MONTH)
        ).show()
    }

    private fun coincide(fecha: String, d: Double?, texto: String): Boolean {
        val fechaOk = fecha.take(10) >= (desde ?: "") && fecha.take(10) <= (hasta ?: "9999")
        val desvioOk = when (filtro) {
            1 -> d != null && abs(d) > 7
            2 -> d != null && abs(d) <= 7
            else -> true
        }
        return fechaOk && desvioOk && (busqueda.isBlank() || texto.contains(
            busqueda,
            ignoreCase = true
        ))
    }

    fun actualizarColaVisible() {
        if (_binding != null) pintar()
    }

    private fun pintar() {
        if (activityMain.obtenerGalponSeleccionadoId() == null) {
            firma = ""
            b.registrarPeso.visibility = View.GONE
            b.registrarPeso.isEnabled = false
            b.lotePesaje.visibility = View.GONE
            b.estadoPesaje.visibility = View.GONE
            b.listaPeso.removeAllViews()
            b.listaPeso.addView(
                EstadoVacio.crear(
                    b.listaPeso, R.drawable.ic_sensor_balanza,
                    "No hay galpón seleccionado",
                    "Selecciona un galpón en Inicio. Si no tienes uno asignado, contacta con el propietario."
                )
            )
            return
        }
        val l = lote
        b.registrarPeso.isEnabled = l != null
        b.lotePesaje.visibility = if (l == null) View.VISIBLE else View.GONE
        b.lotePesaje.text = if (l == null) "No hay lote activo" else ""
        val pendientes = Hu56OfflineQueue.registrosVisibles(requireContext())
            .filter { it.optString("tipo") == "pesaje" && it.optString("estado") != "SINCRONIZADO" }
            .mapNotNull { item ->
                runCatching {
                    item to Gson().fromJson(
                        item.getString("payload"),
                        PesajeRequest::class.java
                    )
                }.getOrNull()
            }.filter { todosLotes.any { lote -> lote.id == it.second.lote_id } }
        val nueva = "$todosLotes|$curvasPorLote|$pesajes|$pendientes"
        if (firma == nueva) return
        firma = nueva
        b.listaPeso.removeAllViews(); anim.comenzar()
        fun fila(
            titulo: String,
            detalle: String,
            estado: String,
            clave: String,
            usuarioId: Int? = null,
            observaciones: String? = null,
            codigoLote: String = ""
        ) {
            val item = ItemPesajeBinding.inflate(layoutInflater, b.listaPeso, false)
            aplicarFuente(item.root)
            item.itemPesoTitulo.text = titulo; item.itemPesoDetalle.text =
                detalle; item.itemPesoEstado.text = estado
            val loteTexto = android.widget.TextView(requireContext()).apply {
                text = codigoLote
                textSize = 13f
                setTextColor(item.itemPesoDetalle.currentTextColor)
                typeface = item.itemPesoDetalle.typeface
            }
            item.root.addView(loteTexto, 0)
            val nota = observaciones?.trim().orEmpty()
            item.itemPesoObservaciones.text = "Observaciones: $nota"
            item.itemPesoObservaciones.visibility = if (nota.isBlank()) View.GONE else View.VISIBLE
            usuarioId?.let { item.root.agregarAutorRegistro(it) }
            b.listaPeso.addView(item.root); animarRegistro(
                item.root,
                clave
            )
        }

        val filas = mutableListOf<Pair<String, () -> Unit>>()
        pendientes.filter { (_, p) ->
            coincide(
                p.fecha,
                todosLotes.firstOrNull { it.id == p.lote_id }
                    ?.let { desvio(p.peso_promedio_g, objetivo(it, p.fecha)) },
                "${p.fecha} ${numero(p.peso_promedio_g)} ${p.cantidad_aves_pesadas} ${p.observaciones}"
            )
        }.forEach { (item, p) ->
            filas.add(p.fecha.take(10) to {
                val datos = org.json.JSONObject(item.getString("payload"))
                val tarjeta = TarjetaRegistroPendiente.crear(
                    b.listaPeso, item, datos, l?.galpon?.nombre ?: "Galpón no disponible"
                )
                b.listaPeso.addView(tarjeta)
                animarRegistro(tarjeta, item.optString("id"))
            })
        }
        pesajes.filter { p ->
            coincide(
                p.fecha,
                todosLotes.firstOrNull { it.id == p.lote_id }
                    ?.let { desvio(p.peso_promedio_g, p.peso_objetivo_g ?: objetivo(it, p.fecha)) },
                "${p.fecha} ${numero(p.peso_promedio_g)} ${p.cantidad_aves_pesadas} ${p.observaciones}"
            )
        }.forEach { p ->
            val dd =
                todosLotes.firstOrNull { it.id == p.lote_id }
                    ?.let { desvio(p.peso_promedio_g, p.peso_objetivo_g ?: objetivo(it, p.fecha)) }
            filas.add(p.fecha.take(10) to {
                fila(
                    "${numero(p.peso_promedio_g)} g",
                    p.cantidad_aves_pesadas?.let { "$it aves pesadas" } ?: "Muestra no registrada",
                    dd?.let { "Desviación: ${numero(it)} %" } ?: "Sin referencia",
                    "p${p.id}",
                    p.usuario_id,
                    p.observaciones,
                    todosLotes.firstOrNull { it.id == p.lote_id }?.codigo ?: "#${p.lote_id}"
                )
            })
        }
        val filtrado = busqueda.isNotBlank() || filtro != 0
        val puedeCrear = l != null && !filtrado && filas.isEmpty()
        b.registrarPeso.visibility = if (puedeCrear) View.GONE else View.VISIBLE
        if (filas.isEmpty()) {
            b.lotePesaje.visibility = View.GONE
            b.listaPeso.addView(
                EstadoVacio.crear(
                    b.listaPeso, R.drawable.ic_sensor_balanza,
                    if (l == null) "No hay lote activo" else if (filtrado) "No hay coincidencias" else "Aún no hay pesajes",
                    if (l == null) "Selecciona un galpón con un lote activo." else if (filtrado) "Prueba con otros filtros." else "Registra el primer peso para seguir el crecimiento del lote.",
                    if (puedeCrear) "+ Registrar peso" else null,
                    if (puedeCrear) ({ formulario() }) else null
                )
            )
        }
        filas.groupBy { it.first }.toSortedMap(compareByDescending<String> { it })
            .forEach { (fecha, registros) ->
                val encabezado = TextView(requireContext()).apply {
                    text = runCatching {
                        SimpleDateFormat("EEEE, d 'de' MMMM 'de' yyyy", Locale("es", "CO")).apply {
                            timeZone = TimeZone.getTimeZone("UTC")
                        }.format(formato().parse(fecha)!!).replaceFirstChar { it.uppercase() }
                    }.getOrDefault(fecha)
                    textSize = 16f
                    setTypeface(null, android.graphics.Typeface.BOLD)
                    setTextColor(
                        androidx.core.content.ContextCompat.getColor(
                            context,
                            R.color.adaptive_text_183c2e
                        )
                    )
                    val densidad = resources.displayMetrics.density
                    setPadding(
                        (2 * densidad).toInt(),
                        (16 * densidad).toInt(),
                        0,
                        (4 * densidad).toInt()
                    )
                }
                b.listaPeso.addView(encabezado)
                animarRegistro(encabezado, "fecha-$fecha", texto = true)
                registros.forEach { it.second.invoke() }
            }
        if (b.listaPeso.childCount == 0) fila(
            "Sin pesajes",
            "Registra el primer pesaje del lote",
            "",
            "vacio"
        )
    }

    private fun mensaje(s: String) = Toast.makeText(requireContext(), s, Toast.LENGTH_LONG).show()
    private fun formulario() {
        val inicial = lote ?: return
        if (inicial.galpon.id != activityMain.obtenerGalponSeleccionadoId()) {
            mensaje("El registro no pertenece al ciclo activo del galpón"); return
        }
        val f = R09RegistrarPesajeBinding.inflate(layoutInflater)
        var fechaSeleccionada = hoy()
        fun fechaVisible() = fechaSeleccionada.split("-").reversed().joinToString("/")
        f.tituloPesaje.text = "Registrar pesaje"
        val opciones = opcionesLote.toList()
        val desplazamiento = 1
        val spinner = f.loteFormularioPeso
        spinner.adapter = MainActivity.SpinnerAdapterEstilizado(
            requireContext(),
            ((if (desplazamiento == 1) listOf("Seleccionar lote") else emptyList()) + opciones.map { it.codigo }).toMutableList()
        )
        spinner.isEnabled = opciones.isNotEmpty()
        spinner.setBackgroundResource(if (opciones.isNotEmpty()) R.drawable.bg_spinner_bitacora else R.drawable.bg_input_event)
        fun elegido() = opciones.getOrNull(spinner.selectedItemPosition - desplazamiento)
        f.fechaPeso.setText(fechaVisible()); f.fechaPeso.isFocusable = false
        f.promedioPeso.setText("")
        f.muestraPeso.setText("")
        f.minPeso.setText("")
        f.maxPeso.setText("")
        f.obsPeso.setText("")
        fun preview() {
            val l = elegido() ?: run {
                f.objetivoManual.setText(""); f.previewPeso.text = "Seleccionar lote"; return
            }
            f.objetivoManual.setText(runCatching {
                objetivo(
                    l,
                    fechaSeleccionada
                )
            }.getOrNull()?.toString() ?: ""); f.previewPeso.text =
                "Peso objetivo: " + (runCatching {
                    objetivo(
                        l,
                        fechaSeleccionada
                    )
                }.getOrNull()?.let { numero(it) + " g" } ?: "Sin referencia")
        }
        spinner.onItemSelectedListener =
            object : android.widget.AdapterView.OnItemSelectedListener {
                override fun onNothingSelected(parent: android.widget.AdapterView<*>?) = Unit
                override fun onItemSelected(
                    parent: android.widget.AdapterView<*>?,
                    view: View?,
                    position: Int,
                    id: Long
                ) {
                    preview()
                }
            }
        preview()
        f.fechaPeso.setOnClickListener {
            val hoy = Calendar.getInstance(TimeZone.getTimeZone("America/Bogota"))
            val c = Calendar.getInstance(hoy.timeZone)
            val formatoFecha = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                timeZone = hoy.timeZone; isLenient = false
            }
            runCatching { formatoFecha.parse(fechaSeleccionada) }.getOrNull()?.let { c.time = it }
            val limite = Calendar.getInstance().apply {
                clear()
                set(
                    hoy.get(Calendar.YEAR),
                    hoy.get(Calendar.MONTH),
                    hoy.get(Calendar.DAY_OF_MONTH),
                    23,
                    59,
                    59
                )
            }
            DatePickerDialog(
                requireContext(),
                { _, y, m, d ->
                    fechaSeleccionada = String.format(
                        Locale.US,
                        "%04d-%02d-%02d",
                        y,
                        m + 1,
                        d
                    )
                    f.fechaPeso.setText(fechaVisible()); preview()
                },
                c.get(Calendar.YEAR),
                c.get(Calendar.MONTH),
                c.get(Calendar.DAY_OF_MONTH)
            ).apply { datePicker.maxDate = limite.timeInMillis }.show()
        }
        val dialog = AlertDialog.Builder(requireContext())
            .setView(f.root)
            .create()
        dialog.setOnShowListener {
            dialog.window?.setBackgroundDrawableResource(android.R.color.transparent)
            dialog.window?.setLayout(
                (resources.displayMetrics.widthPixels * 0.92f).toInt(),
                WindowManager.LayoutParams.WRAP_CONTENT
            )
            dialog.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            f.btnCancelarEvento.setOnClickListener { dialog.dismiss() }
            f.btnGuardarEvento.text = "Guardar registro"
            f.btnGuardarEvento.setOnClickListener {
                val l =
                    elegido() ?: run { mensaje("Selecciona un lote"); return@setOnClickListener }
                if (activityMain.obtenerGalponSeleccionadoId() != l.galpon.id || opcionesLote.none { it.id == l.id }) {
                    mensaje("El galpón o ciclo cambió. Abre nuevamente el formulario"); return@setOnClickListener
                }
                fun valor(e: EditText) = e.text.toString().replace(',', '.').toDoubleOrNull()
                val peso = valor(f.promedioPeso);
                val muestra = f.muestraPeso.text.toString().toIntOrNull();
                val min = valor(f.minPeso);
                val max = valor(f.maxPeso);
                val fecha = fechaSeleccionada
                val valida = runCatching {
                    formato().format(formato().parse(fecha)!!) == fecha && dia(
                        l,
                        fecha
                    ) > 0 && fecha <= hoy()
                }.getOrDefault(false)
                if (!valida || peso == null || !peso.isFinite() || peso <= 0 || peso > 10000 || (f.muestraPeso.text.isNotBlank() && (muestra == null || muestra !in 1..l.cantidad_inicial)) || (f.minPeso.text.isNotBlank() && (min == null || !min.isFinite() || min <= 0 || min > peso)) || (f.maxPeso.text.isNotBlank() && (max == null || !max.isFinite() || max < peso || max > 10000))) {
                    mensaje("Revisa fecha, peso y cantidad de aves"); return@setOnClickListener
                }
                val objetivoManual = valor(f.objetivoManual)
                if (f.objetivoManual.text.isNotBlank() && (objetivoManual == null || !objetivoManual.isFinite() || objetivoManual <= 0 || objetivoManual > 10000)) {
                    mensaje("Revisa el peso objetivo"); return@setOnClickListener
                }
                val req = PesajeRequest(
                    l.id,
                    fecha,
                    peso,
                    muestra,
                    min,
                    max,
                    objetivoManual,
                    f.obsPeso.text.toString().trim()
                )
                if (Hu56OfflineQueue.guardar(requireContext(), "pesaje", req)) {
                    dialog.dismiss(); pintar(); actualizarSilenciosamente(forzar = true)
                } else mensaje("No se pudo guardar")
            }
        }; dialog.show()
    }

    private fun aplicarFuente(v: View) {
        if (v is TextView) {
            val negrita = v.typeface?.isBold == true
            v.typeface = android.graphics.Typeface.create(
                "sans-serif",
                if (negrita) android.graphics.Typeface.BOLD else android.graphics.Typeface.NORMAL
            )
            v.letterSpacing = 0f
        }
        if (v is ViewGroup) for (i in 0 until v.childCount) aplicarFuente(v.getChildAt(i))
    }

    override fun onPause() {
        carga?.cancel(); super.onPause()
    }

    override fun onDestroyView() {
        carga?.cancel(); clavesAnimadas.clear(); animacionHasta = 0L; _binding =
            null; super.onDestroyView()
    }
}
