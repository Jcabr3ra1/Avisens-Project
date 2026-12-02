import { describe, expect, it } from 'vitest'
import { payloadEdicionZona, prepararZona, type FormularioZona } from './zona'

const form: FormularioZona = { nombre: ' Entrada ', codigo: 'Z-1', tipo: 'ventilacion', xInicio: '0', yInicio: '0', xFin: '5', yFin: '10', color: '#276b4c' }
const galpon = { id: 12, ancho_metros: 8, largo_metros: 20 }

describe('zonas del galpón padre', () => {
  it('fija el padre y conserva coordenadas cero', () => {
    expect(prepararZona(form, galpon)).toEqual({ payload: { galpon_id: 12, nombre: 'Entrada', codigo: 'Z-1', tipo_zona: 'ventilacion', coordenada_x_inicio: 0, coordenada_y_inicio: 0, coordenada_x_fin: 5, coordenada_y_fin: 10, color_visualizacion: '#276b4c' }, error: '' })
  })
  it('rechaza coordenadas incompletas, invertidas o fuera del galpón', () => {
    for (const cambios of [{ xInicio: '' }, { xFin: '0' }, { xFin: '9' }, { yFin: '21' }, { xFin: 'NaN' }]) {
      expect(prepararZona({ ...form, ...cambios }, galpon).error).toBeTruthy()
    }
  })
  it('permite registrar una zona sin coordenadas y rechaza nombres vacíos', () => {
    expect(prepararZona({ ...form, xInicio: '', yInicio: '', xFin: '', yFin: '' }, galpon).error).toBe('')
    expect(prepararZona({ ...form, nombre: '' }, galpon).error).toBeTruthy()
  })
  it('al editar limpia campos opcionales vacíos y conserva coordenadas presentes', () => {
    expect(payloadEdicionZona({ galpon_id: 12, nombre: 'Entrada', coordenada_x_inicio: 0 })).toMatchObject({ galpon_id: 12, nombre: 'Entrada', codigo: null, tipo_zona: null, coordenada_x_inicio: 0, coordenada_x_fin: null, color_visualizacion: null })
  })
})
