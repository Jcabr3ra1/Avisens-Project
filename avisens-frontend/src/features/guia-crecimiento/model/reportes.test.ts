import { describe, expect, it } from 'vitest'
import type { Lote } from '@features/lotes/api/lotes'
import type { CurvaCrecimiento } from '@features/predicciones/api/predicciones'
import type { IndicadorLote, PlanAlimentoGuia } from '../api/guiaCrecimiento'
import { crearCsv, crearPdfReporteLote } from './reportes'

const loteDemo: Lote = {
  id: 10,
  codigo: 'LOT-2026-000004',
  fecha_ingreso: '2026-11-20',
  cantidad_inicial: 500,
  raza: 'Ross 308',
  sexo: 'mixto',
  marca_alimento: 'Pollito',
  linea_genetica: { id: 1, codigo: 'R308', nombre: 'Ross 308' },
  costo_pollito_unitario: null,
  presupuesto_total_cop: null,
  fecha_salida_estimada: '2026-12-18',
  fecha_salida_real: null,
  estado: 'activo',
  galpon: { id: 2, nombre: 'Galpón 1', granja: { id: 1, nombre: 'Granja Norte', propietario_id: 1 } },
}

const indicadoresDemo: IndicadorLote[] = [
  {
    id: 1,
    lote_id: 10,
    fecha: '2026-11-21T00:00:00.000Z',
    dia_vida: 1,
    peso_promedio_g: 58,
    fcr: 1.1,
    consumo_acumulado_g: 25,
    estado_calculo: 'calculado',
    revision_calculo: 1,
    estado_peso: 'disponible',
    pesaje_fecha_snapshot: '2026-11-21',
  },
]

const curvaDemo: CurvaCrecimiento = {
  lote_id: 10,
  codigo: 'LOT-2026-000004',
  dia_actual: 13,
  dia_final: 29,
  peso_objetivo_g: 1810,
  referencias: { genetica: { linea: 'Ross 308', sexo: 'mixto', version: 1, fuente: 'test' }, marca: null },
  serie: [
    { dia: 1, real_g: 58, proyectado_g: 56, min_g: 50, max_g: 62, estandar_g: 55, marca_g: null },
  ],
  resumen: {
    ultimo_pesaje: { dia: 1, peso_g: 58 },
    desvio_vs_estandar_pct: 5.5,
    peso_final_g: 1920,
    dia_al_objetivo: 28,
    fecha_al_objetivo: '2026-12-17',
    punto_inflexion: { dia: 18, peso_g: 850, ganancia_max_g_dia: 75 },
  },
  modelo: { nombre: 'gompertz', version: '2', confianza: 0.85, puntos_usados: 3 },
}

const alimentoDemo = {
  resultado: { consumo_por_ave_g: 2528, consumo_total_kg: 1264 },
} as unknown as PlanAlimentoGuia

describe('crearCsv', () => {
  it('conserva tildes, comillas y saltos de línea en formato CSV', () => {
    expect(crearCsv(['Lote', 'Observación'], [['L-1', 'Dijo "alto",\nrevisar']])).toBe(
      '\uFEFF"Lote","Observación"\r\n"L-1","Dijo ""alto"",\nrevisar"',
    )
  })

  it('neutraliza fórmulas en texto y conserva números negativos', () => {
    expect(crearCsv(['Nombre', 'Desvío'], [['=SUMA(A1:A2)', -2.5]])).toBe(
      '\uFEFF"Nombre","Desvío"\r\n"\'=SUMA(A1:A2)","-2.5"',
    )
  })
})

describe('crearPdfReporteLote', () => {
  it('genera un PDF descargable válido para el reporte del lote', () => {
    const bytes = crearPdfReporteLote(loteDemo, indicadoresDemo, curvaDemo, alimentoDemo)
    const texto = new TextDecoder('latin1').decode(bytes)
    expect(texto.startsWith('%PDF-1.4')).toBe(true)
    expect(texto.trimEnd().endsWith('%%EOF')).toBe(true)
  })
})
