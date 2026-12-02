import { describe, expect, it } from 'vitest'
import {
  errorDeConsumo,
  FORMULARIO_CONSUMO_INICIAL,
  ALIMENTO_MAXIMO_KG,
  AGUA_MAXIMO_LITROS,
  avesAlDia,
  indicadoresConsumo,
  relacionFueraDeRango,
  type FormularioConsumo,
} from './consumoDiario'

function formConsumo(datos: Partial<FormularioConsumo> = {}): FormularioConsumo {
  return {
    ...FORMULARIO_CONSUMO_INICIAL,
    lote_id: '1',
    tipo_alimento_id: '2',
    fecha: '2026-10-30',
    alimento_kg: '150',
    agua_litros: '300',
    ...datos,
  }
}

describe('errorDeConsumo', () => {
  it('acepta consumo válido', () => {
    expect(errorDeConsumo(formConsumo())).toBe('')
  })

  it('exige registrar al menos alimento o agua', () => {
    expect(errorDeConsumo(formConsumo({ alimento_kg: '', agua_litros: '' }))).toMatch(/al menos/)
  })

  it('exige tipo de alimento si se registra alimento', () => {
    expect(errorDeConsumo(formConsumo({ tipo_alimento_id: '', alimento_kg: '50', agua_litros: '' }))).toMatch(/tipo de alimento/)
  })

  it('rechaza cantidades astronómicas de alimento con margen amplio', () => {
    expect(errorDeConsumo(formConsumo({ alimento_kg: String(ALIMENTO_MAXIMO_KG + 1) }))).toMatch(/razonable/)
    expect(errorDeConsumo(formConsumo({ alimento_kg: '1.11111111111111e+40' }))).toMatch(/razonable/)
  })

  it('rechaza cantidades astronómicas de agua con margen amplio', () => {
    expect(errorDeConsumo(formConsumo({ agua_litros: String(AGUA_MAXIMO_LITROS + 1) }))).toMatch(/razonable/)
    expect(errorDeConsumo(formConsumo({ agua_litros: '1.11111111111111e+50' }))).toMatch(/razonable/)
  })
})

describe('avesAlDia (HU-28, escenario 1)', () => {
  const mortalidad = [
    { lote_id: 1, fecha: '2026-11-01', cantidad_aves: 10 },
    { lote_id: 1, fecha: '2026-11-03', cantidad_aves: 5 },
    { lote_id: 2, fecha: '2026-11-01', cantidad_aves: 99 },
  ]

  it('descuenta solo las muertes del lote anteriores a la fecha', () => {
    expect(avesAlDia(1, '2026-11-03T00:00:00Z', 1000, mortalidad)).toBe(990)
    expect(avesAlDia(1, '2026-11-04', 1000, mortalidad)).toBe(985)
  })

  it('devuelve null sin aves alojadas conocidas', () => {
    expect(avesAlDia(1, '2026-11-04', undefined, mortalidad)).toBeNull()
    expect(avesAlDia(2, '2026-11-04', 50, mortalidad)).toBeNull()
  })
})

describe('indicadoresConsumo (HU-28, escenario 1)', () => {
  it('calcula gramos y mililitros por ave y la relación agua/alimento', () => {
    expect(indicadoresConsumo({ alimento_kg: 150, agua_litros: 300 }, 1000)).toEqual({
      alimentoGramosPorAve: 150,
      aguaMililitrosPorAve: 300,
      relacionAguaAlimento: 2,
    })
  })

  it('deja en null lo que no se puede calcular', () => {
    expect(indicadoresConsumo({ alimento_kg: null, agua_litros: 300 }, null)).toEqual({
      alimentoGramosPorAve: null,
      aguaMililitrosPorAve: null,
      relacionAguaAlimento: null,
    })
  })

  it('marca la relación fuera del rango esperado', () => {
    expect(relacionFueraDeRango(1.2)).toBe(true)
    expect(relacionFueraDeRango(1.9)).toBe(false)
    expect(relacionFueraDeRango(null)).toBe(false)
  })
})
