import type { ZonaGalpon } from '@features/galpones/api/zonas'

interface RectanguloZona {
  zona: ZonaGalpon
  x: number
  y: number
  ancho: number
  alto: number
  color: string | null
}

function esCoordenada(valor: number | null): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0
}

function dimensionValida(valor: number | null): number | null {
  return esCoordenada(valor) && valor > 0 ? valor : null
}

export function calcularPlanoGalpon(
  zonas: readonly ZonaGalpon[],
  anchoMetros: number | null,
  largoMetros: number | null,
) {
  const ubicadas: RectanguloZona[] = []
  const sinUbicacion: ZonaGalpon[] = []
  const anchoReal = dimensionValida(anchoMetros)
  const largoReal = dimensionValida(largoMetros)
  let maxX = 0
  let maxY = 0

  for (const zona of zonas) {
    const {
      coordenada_x_inicio: xInicio,
      coordenada_x_fin: xFin,
      coordenada_y_inicio: yInicio,
      coordenada_y_fin: yFin,
      color_visualizacion: color,
    } = zona

    if (
      !esCoordenada(xInicio) || !esCoordenada(xFin) ||
      !esCoordenada(yInicio) || !esCoordenada(yFin) ||
      xInicio === xFin || yInicio === yFin
    ) {
      sinUbicacion.push(zona)
      continue
    }

    ubicadas.push({
      zona,
      x: Math.min(xInicio, xFin),
      y: Math.min(yInicio, yFin),
      ancho: Math.abs(xFin - xInicio),
      alto: Math.abs(yFin - yInicio),
      color: color && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : null,
    })
    maxX = Math.max(maxX, xInicio, xFin)
    maxY = Math.max(maxY, yInicio, yFin)
  }

  return {
    ancho: anchoReal ?? (maxX || 1),
    largo: largoReal ?? (maxY || 1),
    escalaReferencial: anchoReal === null || largoReal === null,
    ubicadas,
    sinUbicacion,
  }
}
