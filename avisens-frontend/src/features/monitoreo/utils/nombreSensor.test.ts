import { describe, expect, it } from 'vitest'
import { baseNombreSensor, construirNombresSensor } from './nombreSensor'

describe('baseNombreSensor', () => {
  it('quita el sufijo aleatorio', () => {
    expect(baseNombreSensor('NIVEL-AGUA-G1-FD1C1A34E5E8')).toBe('NIVEL-AGUA-G1')
    expect(baseNombreSensor('TEMPERATURA-G12-D8078B5FBEEA')).toBe('TEMPERATURA-G12')
  })
  it('quita el consecutivo de los sensores de siembra', () => {
    expect(baseNombreSensor('TEMP-G1-01')).toBe('TEMP-G1')
  })
  it('deja igual un código sin -G<n>', () => {
    expect(baseNombreSensor('K1')).toBe('K1')
  })
})

describe('construirNombresSensor', () => {
  it('no numera cuando solo hay uno', () => {
    const nombres = construirNombresSensor([{ id: 5, codigo: 'NIVEL-AGUA-G1-FD1C1A34E5E8' }])
    expect(nombres.get(5)).toBe('NIVEL-AGUA-G1')
  })
  it('numera por id cuando hay varios del mismo tipo', () => {
    const nombres = construirNombresSensor([
      { id: 9, codigo: 'NIVEL-AGUA-G1-BBBBBBBBBBBB' },
      { id: 3, codigo: 'NIVEL-AGUA-G1-AAAAAAAAAAAA' },
      { id: 4, codigo: 'TEMPERATURA-G1-CCCCCCCCCCCC' },
    ])
    expect(nombres.get(3)).toBe('NIVEL-AGUA-G1-1')
    expect(nombres.get(9)).toBe('NIVEL-AGUA-G1-2')
    expect(nombres.get(4)).toBe('TEMPERATURA-G1')
  })
})
