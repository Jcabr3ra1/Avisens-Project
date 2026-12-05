import { describe, expect, it } from 'vitest'
import { claveIconoSensor } from './iconoSensor3d'

describe('claveIconoSensor', () => {
  it('reconoce los tipos del catálogo y de la web', () => {
    expect(claveIconoSensor('temperatura')).toBe('temperatura')
    expect(claveIconoSensor('Humedad')).toBe('humedad')
    expect(claveIconoSensor('nivel_agua')).toBe('agua')
    expect(claveIconoSensor('Nivel de agua')).toBe('agua')
    expect(claveIconoSensor('calidad de aire')).toBe('aire')
    expect(claveIconoSensor('co2')).toBe('aire')
    expect(claveIconoSensor('luminosidad')).toBe('luz')
    expect(claveIconoSensor('peso')).toBe('peso')
  })
  it('usa el icono genérico para lo desconocido', () => {
    expect(claveIconoSensor('ventilador')).toBe('generico')
    expect(claveIconoSensor('')).toBe('generico')
  })
})
