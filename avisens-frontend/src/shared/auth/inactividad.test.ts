import { describe, expect, it } from 'vitest'
import { LIMITE_INACTIVIDAD_MS, sesionVencida } from './inactividad'

describe('sesionVencida (HU-14, escenario 3)', () => {
  const ahora = Date.parse('2026-12-02T15:00:00Z')

  it('el límite es de 30 minutos', () => {
    expect(LIMITE_INACTIVIDAD_MS).toBe(30 * 60_000)
  })

  it('con actividad reciente la sesión sigue abierta', () => {
    expect(sesionVencida(ahora - 29 * 60_000, ahora)).toBe(false)
  })

  it('después de más de 30 minutos sin actividad se vence', () => {
    expect(sesionVencida(ahora - 31 * 60_000, ahora)).toBe(true)
  })

  it('sin registro de actividad no cierra la sesión', () => {
    expect(sesionVencida(0, ahora)).toBe(false)
    expect(sesionVencida(Number.NaN, ahora)).toBe(false)
  })
})
