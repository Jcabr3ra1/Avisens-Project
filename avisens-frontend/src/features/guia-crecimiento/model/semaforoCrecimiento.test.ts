import { describe, expect, it } from 'vitest'
import type { CurvaCrecimiento } from '@features/predicciones/api/predicciones'
import { evaluarSemaforoDia } from './semaforoCrecimiento'

function crearCurva(): CurvaCrecimiento {
  return {
    lote_id: 1,
    codigo: 'LOT-1',
    dia_actual: 10,
    dia_final: 30,
    peso_objetivo_g: 2200,
    referencias: { genetica: { linea: 'Ross 308', sexo: 'mixto', version: 1, fuente: 'x' }, marca: null },
    serie: [
      { dia: 1, real_g: 42, proyectado_g: 44, min_g: 40, max_g: 48, estandar_g: 55, marca_g: null },
      { dia: 5, real_g: 120, proyectado_g: 122, min_g: 110, max_g: 135, estandar_g: 130, marca_g: null },
      { dia: 8, real_g: 215, proyectado_g: 215, min_g: 200, max_g: 230, estandar_g: 212, marca_g: null },
      { dia: 10, real_g: 340, proyectado_g: 335, min_g: 310, max_g: 360, estandar_g: 300, marca_g: null },
      { dia: 12, real_g: null, proyectado_g: 440, min_g: 410, max_g: 470, estandar_g: 410, marca_g: null },
    ],
    resumen: {
      ultimo_pesaje: { dia: 10, peso_g: 340 },
      desvio_vs_estandar_pct: 13.3,
      peso_final_g: 2300,
      dia_al_objetivo: 29,
      fecha_al_objetivo: '2026-12-20',
      punto_inflexion: { dia: 20, peso_g: 900, ganancia_max_g_dia: 80 },
    },
    modelo: { nombre: 'gompertz', version: '2', confianza: 0.85, puntos_usados: 4 },
  }
}

describe('evaluarSemaforoDia', () => {
  it('marca por encima de lo previsto cuando supera el +3 %', () => {
    const res = evaluarSemaforoDia(crearCurva(), 10)
    expect(res.estado).toBe('encima')
    expect(res.titulo).toBe('Por encima de lo previsto')
    expect(res.fuente).toBe('real')
    expect(res.desvioPct).toBeCloseTo(13.33, 1)
  })

  it('marca en lo previsto dentro del margen de ±3 %', () => {
    const res = evaluarSemaforoDia(crearCurva(), 8)
    expect(res.estado).toBe('en_previsto')
    expect(res.titulo).toBe('En lo previsto')
  })

  it('marca por debajo (atención) entre -3 % y -15 %', () => {
    const res = evaluarSemaforoDia(crearCurva(), 5)
    expect(res.estado).toBe('atencion')
    expect(res.titulo).toBe('Por debajo de lo previsto')
  })

  it('marca muy por debajo (crítico) cuando cae -15 % o más', () => {
    const res = evaluarSemaforoDia(crearCurva(), 1)
    expect(res.estado).toBe('critico')
    expect(res.titulo).toBe('Muy por debajo de lo previsto')
  })

  it('usa proyección cuando el día no tiene pesaje real pero hay 3+ pesajes', () => {
    const res = evaluarSemaforoDia(crearCurva(), 12)
    expect(res.estado).toBe('encima')
    expect(res.fuente).toBe('proyectado')
    expect(res.detalle).toContain('proyección')
  })

  it('devuelve sin_datos si no hay referencia ni datos suficientes', () => {
    const sinPuntos = crearCurva()
    sinPuntos.modelo.puntos_usados = 1
    const res = evaluarSemaforoDia(sinPuntos, 12)
    expect(res.estado).toBe('sin_datos')
  })
})
