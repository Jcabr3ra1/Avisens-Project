import type { ProspectosQuery } from '../api/prospectos'

export interface FiltrosRango {
  fechaDesde: string
  fechaHasta: string
  puntajeMin: string
  puntajeMax: string
}

export function errorDeRango(filtros: FiltrosRango): string {
  if (filtros.fechaDesde && filtros.fechaHasta && filtros.fechaDesde > filtros.fechaHasta) {
    return 'La fecha desde debe ser anterior o igual a la fecha hasta.'
  }
  for (const valor of [filtros.puntajeMin, filtros.puntajeMax]) {
    if (valor !== '' && (!Number.isInteger(Number(valor)) || Number(valor) < 0 || Number(valor) > 12)) {
      return 'El puntaje debe ser un número entero entre 0 y 12.'
    }
  }
  if (filtros.puntajeMin !== '' && filtros.puntajeMax !== '' && Number(filtros.puntajeMin) > Number(filtros.puntajeMax)) {
    return 'El puntaje mínimo debe ser menor o igual al máximo.'
  }
  return ''
}

export function queryDeRango(filtros: FiltrosRango): ProspectosQuery {
  return {
    ...(filtros.fechaDesde ? { fecha_desde: filtros.fechaDesde } : {}),
    ...(filtros.fechaHasta ? { fecha_hasta: filtros.fechaHasta } : {}),
    ...(filtros.puntajeMin !== '' ? { puntaje_min: Number(filtros.puntajeMin) } : {}),
    ...(filtros.puntajeMax !== '' ? { puntaje_max: Number(filtros.puntajeMax) } : {}),
  }
}

export function cumpleRango(prospecto: { fechaInicio: string; puntaje: number }, filtros: FiltrosRango): boolean {
  if (errorDeRango(filtros)) return false
  const fecha = new Date(prospecto.fechaInicio).getTime()
  const desde = filtros.fechaDesde ? new Date(`${filtros.fechaDesde}T00:00:00-05:00`).getTime() : -Infinity
  const hasta = filtros.fechaHasta ? new Date(`${filtros.fechaHasta}T00:00:00-05:00`).getTime() + 86_400_000 : Infinity
  return fecha >= desde && fecha < hasta
    && (filtros.puntajeMin === '' || prospecto.puntaje >= Number(filtros.puntajeMin))
    && (filtros.puntajeMax === '' || prospecto.puntaje <= Number(filtros.puntajeMax))
}
