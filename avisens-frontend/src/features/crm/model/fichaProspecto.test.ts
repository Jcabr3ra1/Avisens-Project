import { describe, expect, it } from 'vitest'
import { contextoComercial, agruparRespuestas } from './fichaProspecto'
import type { ProspectoDetalle } from '../api/prospectos'

describe('HU-38 ficha comercial', () => {
  it('presenta campos ausentes sin inferir presupuesto ni conectividad', () => {
    const datos = contextoComercial({ conectividad_limitada: false } as ProspectoDetalle)
    expect(datos.find((dato) => dato.etiqueta === 'Presupuesto')?.valor).toBe('Sin dato')
    expect(datos.find((dato) => dato.etiqueta === 'Conectividad')?.valor).toBe('Sin dato')
  })
  it('reutiliza intención, plazo y respuesta de presupuesto', () => {
    const datos = contextoComercial({ intencion_comercial: 'Comprar', plazo_comercial: 'Este mes', conectividad_comercial: 'WiFi', respuestas: [{ pregunta_texto: '¿Presupuesto disponible?', respuesta_texto: 'Dos millones' }] } as ProspectoDetalle)
    expect(datos).toContainEqual({ etiqueta: 'Presupuesto', valor: 'Dos millones' })
    expect(datos).toContainEqual({ etiqueta: 'Plazo de compra', valor: 'Este mes' })
  })
  it('agrupa respuestas guardadas sin fabricar preguntas saltadas', () => {
    expect(agruparRespuestas([{ bloque: 'A', respuesta_texto: 'Sí' }, { bloque: null, respuesta_texto: 'Otro' }] as ProspectoDetalle['respuestas']).map((bloque) => bloque.nombre)).toEqual(['A', 'Sin bloque'])
  })
})
