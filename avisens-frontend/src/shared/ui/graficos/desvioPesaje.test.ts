import { describe, expect, it } from 'vitest'
import { desvioDelPesaje, pesajeFueraDeCurva } from './desvioPesaje'

describe('desvío del pesaje frente a la curva (HU-26)', () => {
  it('compara con el estándar genético', () => {
    expect(desvioDelPesaje({ real_g: 900, estandar_g: 1000, marca_g: 950 })).toBe(-10)
    expect(pesajeFueraDeCurva({ real_g: 900, estandar_g: 1000, marca_g: 950 })).toBe(true)
  })

  it('sin estándar usa la curva de la marca', () => {
    expect(desvioDelPesaje({ real_g: 1000, estandar_g: null, marca_g: 950 })).toBe(5.3)
    expect(pesajeFueraDeCurva({ real_g: 1000, estandar_g: null, marca_g: 950 })).toBe(false)
  })

  it('dentro de ±7 % no se marca', () => {
    expect(pesajeFueraDeCurva({ real_g: 1070, estandar_g: 1000, marca_g: null })).toBe(false)
    expect(pesajeFueraDeCurva({ real_g: 1071, estandar_g: 1000, marca_g: null })).toBe(true)
  })

  it('sin pesaje o sin referencia no hay desvío', () => {
    expect(desvioDelPesaje({ real_g: null, estandar_g: 1000, marca_g: null })).toBeNull()
    expect(desvioDelPesaje({ real_g: 900, estandar_g: null, marca_g: null })).toBeNull()
  })
})
