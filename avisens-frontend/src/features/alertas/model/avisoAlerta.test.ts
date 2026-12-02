import { describe, expect, it } from 'vitest'
import type { Notificacion } from '@features/notificaciones/api/notificaciones'
import { alertasNuevas, esAvisoCritico, ultimoId } from './avisoAlerta'

const notificacion = (id: number, cambios: Partial<Notificacion> = {}): Notificacion => ({
  id,
  usuario_id: 9,
  tipo: 'alerta',
  titulo: 'Alerta por revisar',
  mensaje: 'Temperatura fuera del rango en la paz, zona Norte: 35 °C (rango 20–30 °C, desviación +16,7 %).',
  leida: false,
  referencia_tipo: 'alerta',
  referencia_id: id,
  fecha_creacion: '2026-12-02T15:00:00Z',
  ...cambios,
})

describe('alertasNuevas', () => {
  it('devuelve las alertas sin leer que llegaron después de la última avisada', () => {
    const lista = [notificacion(12), notificacion(10), notificacion(8)]
    expect(alertasNuevas(lista, 9).map((n) => n.id)).toEqual([10, 12])
  })

  it('no repite las que el operario ya leyó', () => {
    expect(alertasNuevas([notificacion(12, { leida: true })], 9)).toEqual([])
  })

  it('ignora las notificaciones que no son de alertas', () => {
    expect(alertasNuevas([notificacion(12, { tipo: 'sistema' })], 9)).toEqual([])
  })
})

describe('esAvisoCritico', () => {
  it('reconoce el título que el backend pone a las alertas de criticidad alta', () => {
    expect(esAvisoCritico({ titulo: 'Alerta crítica' })).toBe(true)
    expect(esAvisoCritico({ titulo: 'Alerta por revisar' })).toBe(false)
  })
})

describe('ultimoId', () => {
  it('toma la más reciente como punto de partida', () => {
    expect(ultimoId([notificacion(3), notificacion(7), notificacion(5)])).toBe(7)
    expect(ultimoId([])).toBe(0)
  })
})
