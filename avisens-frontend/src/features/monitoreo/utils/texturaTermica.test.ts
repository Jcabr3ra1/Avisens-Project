import { describe, expect, it } from 'vitest'
import { rectanguloDeZona } from './texturaTermica'

const zona = (xi: number | null, yi: number | null, xf: number | null, yf: number | null) => ({
  coordenada_x_inicio: xi,
  coordenada_y_inicio: yi,
  coordenada_x_fin: xf,
  coordenada_y_fin: yf,
})

// galpon de 20 x 40 m dibujado en una textura de 200 x 400 px (10 px por metro)
describe('rectanguloDeZona', () => {
  it('una zona que empieza en (0, 0) se dibuja en la esquina del mapa, no en el centro', () => {
    expect(rectanguloDeZona(zona(0, 0, 10, 20), 20, 40, 200, 400)).toEqual({ x: 0, y: 0, w: 100, h: 200 })
  })

  it('una zona que ocupa todo el galpon cubre toda la textura', () => {
    expect(rectanguloDeZona(zona(0, 0, 20, 40), 20, 40, 200, 400)).toEqual({ x: 0, y: 0, w: 200, h: 400 })
  })

  it('una zona desplazada respeta su origen medido desde el borde', () => {
    expect(rectanguloDeZona(zona(5, 10, 15, 30), 20, 40, 200, 400)).toEqual({ x: 50, y: 100, w: 100, h: 200 })
  })

  it('devuelve null si falta alguna coordenada', () => {
    expect(rectanguloDeZona(zona(null, 0, 10, 20), 20, 40, 200, 400)).toBeNull()
    expect(rectanguloDeZona(zona(0, 0, 10, null), 20, 40, 200, 400)).toBeNull()
  })
})
