import { describe, expect, it } from 'vitest'
import { cumpleRango, errorDeRango, queryDeRango } from './filtrosRango'

const filtros = { fechaDesde: '2026-11-01', fechaHasta: '2026-11-01', puntajeMin: '0', puntajeMax: '6' }

describe('rango comercial', () => {
  it('incluye todo el día colombiano y ambos límites del puntaje', () => {
    expect(cumpleRango({ fechaInicio: '2026-11-01T05:00:00Z', puntaje: 0 }, filtros)).toBe(true)
    expect(cumpleRango({ fechaInicio: '2026-11-02T04:59:59.999Z', puntaje: 6 }, filtros)).toBe(true)
    expect(cumpleRango({ fechaInicio: '2026-11-01T04:59:59Z', puntaje: 6 }, filtros)).toBe(false)
    expect(cumpleRango({ fechaInicio: '2026-11-02T05:00:00Z', puntaje: 6 }, filtros)).toBe(false)
    expect(cumpleRango({ fechaInicio: '2026-11-01T12:00:00Z', puntaje: 7 }, filtros)).toBe(false)
  })
  it('serializa el mismo rango para la exportación y conserva el cero', () => {
    expect(queryDeRango(filtros)).toEqual({ fecha_desde: '2026-11-01', fecha_hasta: '2026-11-01', puntaje_min: 0, puntaje_max: 6 })
    expect(queryDeRango({ fechaDesde: '', fechaHasta: '', puntajeMin: '', puntajeMax: '' })).toEqual({})
  })
  it('rechaza rangos invertidos y puntajes fuera de escala', () => {
    expect(errorDeRango({ ...filtros, fechaHasta: '2026-10-31' })).toBeTruthy()
    expect(errorDeRango({ ...filtros, puntajeMin: '7' })).toBeTruthy()
    expect(errorDeRango({ ...filtros, puntajeMax: '13' })).toBeTruthy()
    expect(errorDeRango({ ...filtros, puntajeMin: '1.5' })).toBeTruthy()
  })
})
