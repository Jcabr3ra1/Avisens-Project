import type { ZonaGalpon } from '@features/galpones/api/zonas'
import { describe, expect, it } from 'vitest'
import { calcularPlanoGalpon } from './planoGalpon'

function zona(cambios: Partial<ZonaGalpon> = {}): ZonaGalpon {
  return {
    id: 1,
    galpon_id: 1,
    nombre: 'Alimentación',
    codigo: null,
    tipo_zona: null,
    coordenada_x_inicio: 2,
    coordenada_y_inicio: 3,
    coordenada_x_fin: 8,
    coordenada_y_fin: 12,
    color_visualizacion: '#aBc',
    activa: true,
    ...cambios,
  }
}

describe('calcularPlanoGalpon', () => {
  it('usa el ancho para X y el largo para Y cuando conoce las dimensiones', () => {
    const alimentacion = zona()

    expect(calcularPlanoGalpon([alimentacion], 10, 20)).toEqual({
      ancho: 10,
      largo: 20,
      escalaReferencial: false,
      ubicadas: [{ zona: alimentacion, x: 2, y: 3, ancho: 6, alto: 9, color: '#aBc' }],
      sinUbicacion: [],
    })
  })

  it('usa el máximo de las coordenadas por eje en escala referencial', () => {
    const descanso = zona({
      id: 2,
      coordenada_x_inicio: 14,
      coordenada_x_fin: 0,
      coordenada_y_inicio: 7,
      coordenada_y_fin: 0,
    })
    const incompleta = zona({ id: 3, coordenada_x_fin: 100, coordenada_y_fin: null })
    const zonas = [zona(), descanso, incompleta]
    const plano = calcularPlanoGalpon(zonas, null, null)

    expect(plano).toMatchObject({ ancho: 14, largo: 12, escalaReferencial: true })
    expect(plano.ubicadas[1]).toMatchObject({ x: 0, y: 0, ancho: 14, alto: 7 })
    expect(calcularPlanoGalpon(zonas, 20, null)).toMatchObject({
      ancho: 20, largo: 12, escalaReferencial: true,
    })
  })

  it('lista las zonas sin un rectángulo válido en el orden recibido', () => {
    const sinUbicacion = [
      zona({ id: 2, coordenada_x_inicio: null }),
      zona({
        id: 3,
        coordenada_x_inicio: null,
        coordenada_y_inicio: null,
        coordenada_x_fin: null,
        coordenada_y_fin: null,
      }),
      zona({ id: 4, coordenada_x_fin: 2 }),
      zona({ id: 5, coordenada_y_fin: Number.POSITIVE_INFINITY }),
      zona({ id: 6, coordenada_x_inicio: -1 }),
      zona({ id: 7, coordenada_y_inicio: Number.NaN }),
    ]
    const plano = calcularPlanoGalpon([zona(), ...sinUbicacion], 10, 20)

    expect(plano.ubicadas).toHaveLength(1)
    expect(plano.sinUbicacion).toEqual(sinUbicacion)
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, null])(
    'mantiene límites positivos y finitos con la dimensión %s',
    (dimension) => {
      expect(calcularPlanoGalpon([], dimension, dimension)).toEqual({
        ancho: 1,
        largo: 1,
        escalaReferencial: true,
        ubicadas: [],
        sinUbicacion: [],
      })
      expect(calcularPlanoGalpon([zona()], dimension, dimension)).toMatchObject({
        ancho: 8, largo: 12, escalaReferencial: true,
      })
    },
  )

  it('acepta los colores hexadecimales y permite un color neutro para los demás', () => {
    const zonas = ['#EF725C', '#abc', '#abcd', 'url(#patron)', '', null]
      .map((color, indice) => zona({ id: indice + 1, color_visualizacion: color }))

    expect(calcularPlanoGalpon(zonas, 10, 20).ubicadas.map(({ color }) => color))
      .toEqual(['#EF725C', '#abc', null, null, null, null])
  })
})
