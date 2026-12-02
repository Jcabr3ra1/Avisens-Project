import type { Lote } from '@features/lotes/api/lotes'
import { gramosALibras } from '@features/lotes/model/pesoObjetivo'
import type { CurvaCrecimiento } from '@features/predicciones/api/predicciones'
import { crearPdfReporte } from '@shared/utils/pdf'
import type {
  IndicadorLote,
  PlanAlimentoGuia,
  RespuestaComparacionLotes,
} from '../api/guiaCrecimiento'

export type ValorCsv = string | number | null

function celdaCsv(valor: ValorCsv): string {
  if (valor === null) return '""'
  const texto = String(valor)
  const seguro = typeof valor === 'string' && /^[\s]*[=+\-@]/.test(texto)
    ? `'${texto}`
    : texto
  return `"${seguro.replace(/"/g, '""')}"`
}

export function crearCsv(encabezados: string[], filas: ValorCsv[][]): string {
  return `\uFEFF${[encabezados, ...filas]
    .map((fila) => fila.map(celdaCsv).join(','))
    .join('\r\n')}`
}

export function crearPdfReporteLote(
  lote: Lote,
  indicadores: IndicadorLote[],
  curva: CurvaCrecimiento | null,
  alimento: PlanAlimentoGuia | null,
): Uint8Array {
  const validos = indicadores
    .filter((i) => i.estado_calculo === 'calculado' && i.dia_vida !== null)
    .sort((a, b) => (a.dia_vida ?? 0) - (b.dia_vida ?? 0))

  const ultimoIndicador = validos.length > 0 ? validos[validos.length - 1] : null
  const avesIniciales = lote.cantidad_inicial
  const avesFinales = lote.cantidad_aves_vendidas ?? avesIniciales
  const pesoFinalG =
    lote.peso_promedio_final_g
    ?? ultimoIndicador?.peso_promedio_g
    ?? curva?.resumen.ultimo_pesaje.peso_g
    ?? 0
  const carneTotalKg = Math.round((avesFinales * pesoFinalG) / 1000)
  const alimentoTotalKg =
    alimento?.resultado.consumo_total_kg
    ?? (ultimoIndicador?.consumo_acumulado_g
      ? Math.round((ultimoIndicador.consumo_acumulado_g * avesFinales) / 1000)
      : 0)
  const fcrFinal = lote.fcr_final ?? ultimoIndicador?.fcr ?? (carneTotalKg > 0 ? (alimentoTotalKg / carneTotalKg) : null)
  const mortalidadPct = Math.round((
    lote.mortalidad_acumulada_final_pct
    ?? (avesIniciales > 0 ? (((avesIniciales - avesFinales) / avesIniciales) * 100) : 0)
  ) * 100) / 100

  const costoEstimadoAlimentoCop = alimentoTotalKg * 2600
  const precioKgVentaCop = lote.precio_venta_kg_cop ?? 6200
  const ingresoVentaCop = lote.valor_venta_total_cop ?? (carneTotalKg * precioKgVentaCop)
  const margenPreliminarCop = ingresoVentaCop - costoEstimadoAlimentoCop

  return crearPdfReporte({
    titulo: 'AVISENS · INFORME DE DESEMPEÑO DEL LOTE',
    subtitulo: `Granja: ${lote.galpon.granja.nombre} · Galpón: ${lote.galpon.nombre}`,
    codigoBadge: lote.codigo,
    metaLineas: [
      `Fecha informe: ${new Date().toLocaleDateString('es-CO')}`,
      `Ingreso: ${lote.fecha_ingreso.slice(0, 10)} · Estado: ${lote.estado.toUpperCase()}`,
      `Línea genética: ${lote.linea_genetica?.nombre ?? 'Estándar'} · Sexo: ${lote.sexo ?? 'Mixto'}`,
    ],
    kpis: {
      titulo: '1. Indicadores Zootécnicos Clave',
      tarjetas: [
        {
          etiqueta: 'Aves encasetadas / actuales',
          valor: `${avesIniciales.toLocaleString('es-CO')} / ${avesFinales.toLocaleString('es-CO')}`,
        },
        {
          etiqueta: 'Peso promedio alcanzado',
          valor: `${pesoFinalG.toLocaleString('es-CO')} g`,
          subtexto: `${gramosALibras(pesoFinalG).toFixed(2)} lb`,
        },
        {
          etiqueta: 'Conversión (FCR)',
          valor: fcrFinal ? fcrFinal.toFixed(2) : '—',
        },
        {
          etiqueta: 'Mortalidad acumulada',
          valor: `${mortalidadPct} %`,
        },
      ],
    },
    financiero: {
      titulo: '2. Balance Financiero Preliminar (Carne vs. Alimento)',
      items: [
        {
          etiqueta: 'Carne total producida',
          valor: `${carneTotalKg.toLocaleString('es-CO')} kg`,
          detalle: `Ingreso: $ ${ingresoVentaCop.toLocaleString('es-CO')} COP`,
        },
        {
          etiqueta: 'Alimento total consumido',
          valor: `${alimentoTotalKg.toLocaleString('es-CO')} kg`,
          detalle: `Costo est.: $ ${costoEstimadoAlimentoCop.toLocaleString('es-CO')} COP`,
        },
        {
          etiqueta: 'Margen bruto de operación',
          valor: `$ ${margenPreliminarCop.toLocaleString('es-CO')} COP`,
          detalle: 'Venta carne menos costo alimento',
          destacado: true,
        },
      ],
    },
    tabla: {
      titulo: '3. Historial de Crecimiento y Consumo',
      columnas: [
        { titulo: 'Día', ancho: 50, alineacion: 'left' },
        { titulo: 'Fecha', ancho: 75, alineacion: 'left' },
        { titulo: 'Peso (g)', ancho: 72, alineacion: 'right' },
        { titulo: 'Peso (lb)', ancho: 65, alineacion: 'right' },
        { titulo: 'Consumo acum.', ancho: 95, alineacion: 'right' },
        { titulo: 'FCR', ancho: 55, alineacion: 'right' },
        { titulo: 'Estado', ancho: 110, alineacion: 'left' },
      ],
      filas: validos.map((ind) => [
        `Día ${ind.dia_vida}`,
        ind.fecha.slice(0, 10),
        ind.peso_promedio_g ? `${ind.peso_promedio_g.toLocaleString('es-CO')} g` : '—',
        ind.peso_promedio_g ? `${gramosALibras(ind.peso_promedio_g).toFixed(2)} lb` : '—',
        ind.consumo_acumulado_g ? `${ind.consumo_acumulado_g.toLocaleString('es-CO')} g/ave` : '—',
        ind.fcr ? ind.fcr.toFixed(2) : '—',
        ind.estado_peso ?? 'Registrado',
      ]),
      mensajeVacio: 'No hay puntos de pesaje registrados para este lote todavía.',
    },
  })
}

export function crearPdfComparativaLotes(comparacion: RespuestaComparacionLotes): Uint8Array {
  const { lote_1: l1, lote_2: l2 } = comparacion
  const pesoL1 = l1.peso_promedio_final_g ? `${l1.peso_promedio_final_g.toLocaleString('es-CO')} g` : '—'
  const pesoL2 = l2.peso_promedio_final_g ? `${l2.peso_promedio_final_g.toLocaleString('es-CO')} g` : '—'

  return crearPdfReporte({
    titulo: 'AVISENS · COMPARATIVA HISTÓRICA DE LOTES',
    subtitulo: `${l1.codigo} (${l1.granja} · ${l1.galpon}) vs. ${l2.codigo} (${l2.granja} · ${l2.galpon})`,
    codigoBadge: `${l1.codigo} vs ${l2.codigo}`,
    metaLineas: [
      `Fecha informe: ${new Date().toLocaleDateString('es-CO')}`,
      `Días comparados: ${comparacion.dias_totales}`,
    ],
    kpis: {
      titulo: '1. Resumen comparativo',
      tarjetas: [
        { etiqueta: `Duración ${l1.codigo} / ${l2.codigo}`, valor: `${l1.duracion_dias} d / ${l2.duracion_dias} d` },
        { etiqueta: 'Peso final', valor: `${pesoL1} / ${pesoL2}` },
        {
          etiqueta: 'Mortalidad final',
          valor: `${l1.mortalidad_acumulada_final_pct ?? '—'}% / ${l2.mortalidad_acumulada_final_pct ?? '—'}%`,
        },
        { etiqueta: 'FCR final', valor: `${l1.fcr_final ?? '—'} / ${l2.fcr_final ?? '—'}` },
      ],
    },
    tabla: {
      titulo: `2. Evolución diaria (${comparacion.dias_totales} días registrados)`,
      columnas: [
        { titulo: 'Día', ancho: 44, alineacion: 'left' },
        { titulo: `Peso ${l1.codigo}`, ancho: 62, alineacion: 'right' },
        { titulo: `Peso ${l2.codigo}`, ancho: 62, alineacion: 'right' },
        { titulo: `Mort. ${l1.codigo}`, ancho: 58, alineacion: 'right' },
        { titulo: `Mort. ${l2.codigo}`, ancho: 58, alineacion: 'right' },
        { titulo: `Alim. ${l1.codigo}`, ancho: 60, alineacion: 'right' },
        { titulo: `Alim. ${l2.codigo}`, ancho: 60, alineacion: 'right' },
        { titulo: `FCR ${l1.codigo}`, ancho: 55, alineacion: 'right' },
        { titulo: `FCR ${l2.codigo}`, ancho: 55, alineacion: 'right' },
      ],
      filas: comparacion.serie.map((item) => [
        `Día ${item.dia}`,
        item.lote_1?.peso_promedio_g ? `${item.lote_1.peso_promedio_g} g` : '—',
        item.lote_2?.peso_promedio_g ? `${item.lote_2.peso_promedio_g} g` : '—',
        item.lote_1?.mortalidad_acumulada_pct !== undefined ? `${item.lote_1.mortalidad_acumulada_pct}%` : '—',
        item.lote_2?.mortalidad_acumulada_pct !== undefined ? `${item.lote_2.mortalidad_acumulada_pct}%` : '—',
        item.lote_1?.alimento_acumulado_kg ? `${Math.round(item.lote_1.alimento_acumulado_kg)} kg` : '—',
        item.lote_2?.alimento_acumulado_kg ? `${Math.round(item.lote_2.alimento_acumulado_kg)} kg` : '—',
        item.lote_1?.fcr ? item.lote_1.fcr.toFixed(2) : '—',
        item.lote_2?.fcr ? item.lote_2.fcr.toFixed(2) : '—',
      ]),
    },
  })
}
