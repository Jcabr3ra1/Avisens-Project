import { describe, expect, it } from 'vitest'
import { rangosDeLaSemana, type UmbralRango } from './rangosSemana'

const umbral = (variable: string, semana: number, min: number, max: number, cambios: Partial<UmbralRango> = {}): UmbralRango => ({
  galpon_id: 3, variable, semana_vida: semana, vigente: true, valor_minimo: min, valor_maximo: max,
  unidad: variable === 'temperatura' ? '°C' : '%', ...cambios,
})

describe('rangosDeLaSemana (HU-52, escenario 1)', () => {
  const umbrales = [
    umbral('temperatura', 0, 30, 32),
    umbral('temperatura', 2, 26, 28),
    umbral('temperatura', 3, 24, 26),
    umbral('humedad', 0, 50, 70),
    umbral('temperatura', 2, 10, 12, { vigente: false }),
    umbral('temperatura', 2, 1, 2, { galpon_id: 9 }),
  ]

  it('toma el umbral vigente de la semana del lote para cada variable', () => {
    expect(rangosDeLaSemana(umbrales, 3, 2)).toEqual([
      { variable: 'temperatura', etiqueta: 'Temperatura', minimo: 26, maximo: 28, unidad: '°C' },
      { variable: 'humedad', etiqueta: 'Humedad', minimo: 50, maximo: 70, unidad: '%' },
    ])
  })

  it('sin umbral para esa semana usa la última configurada antes', () => {
    expect(rangosDeLaSemana(umbrales, 3, 6)[0]).toMatchObject({ minimo: 24, maximo: 26 })
  })

  it('devuelve vacío si el galpón no tiene umbrales', () => {
    expect(rangosDeLaSemana(umbrales, 77, 2)).toEqual([])
  })
})
