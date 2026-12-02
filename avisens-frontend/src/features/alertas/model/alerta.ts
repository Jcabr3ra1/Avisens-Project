import type { Alerta as AlertaApi, EstadoAlerta } from '../api/alertas'

export type { AlertaApi as Alerta, EstadoAlerta }

export type FiltroEstado = EstadoAlerta | 'todas' | 'activas'
export type FiltroCriticidad = 'alta' | 'media' | 'baja' | 'todas'

export interface FiltrosAlertas {
  estado: FiltroEstado
  criticidad: FiltroCriticidad
  galponId: string
}

export interface ResumenAlertas {
  total: number
  abiertas: number
  enProceso: number
  criticas: number
}

export function obtenerResumenAlertas(alertas: AlertaApi[]): ResumenAlertas {
  return {
    total: alertas.length,
    abiertas: alertas.filter((alerta) => alerta.estado === 'abierta').length,
    enProceso: alertas.filter((alerta) => alerta.estado === 'en_proceso').length,
    criticas: alertas.filter(
      (alerta) => esCriticidadAlta(alerta.criticidad) && alerta.estado !== 'cerrada',
    ).length,
  }
}

export function filtrarAlertas(
  alertas: AlertaApi[],
  filtros: FiltrosAlertas,
): AlertaApi[] {
  return alertas.filter((alerta) => {
    const coincideEstado =
      filtros.estado === 'todas' ||
      (filtros.estado === 'activas' ? alerta.estado !== 'cerrada' : alerta.estado === filtros.estado)
    // El desplegable ofrece "Crítica" como 'alta', que es el techo de la
    // escala. Se compara por esCriticidadAlta y no en crudo para que los datos
    // escritos antes de unificar la escala sigan encontrándose.
    const coincideCriticidad =
      filtros.criticidad === 'todas' ||
      (filtros.criticidad === 'alta'
        ? esCriticidadAlta(alerta.criticidad)
        : normalizarCriticidad(alerta.criticidad) === filtros.criticidad)
    const coincideGalpon =
      filtros.galponId === 'todos' || alerta.galpon_id === Number(filtros.galponId)
    return coincideEstado && coincideCriticidad && coincideGalpon
  })
}

export function etiquetaEstado(estado: EstadoAlerta): string {
  if (estado === 'abierta') return 'Por atender'
  if (estado === 'en_proceso') return 'En atención'
  return 'Cerrada'
}

// La escala es baja/media/alta y 'alta' es el techo. Se sigue aceptando
// 'critica' porque estuvo permitida hasta que se unificó la escala: cualquier
// fila vieja con ese valor debe seguir contando como grave, no caer al último
// return y mostrarse como "Informativa", que es el bug que hubo aquí.
export function esCriticidadAlta(criticidad: string): boolean {
  const normalizada = normalizarCriticidad(criticidad)
  return normalizada === 'alta' || normalizada === 'critica'
}

// El campo aceptó texto libre hasta que el backend le puso @IsIn, así que
// llegaron a convivir 'critica' y 'crítica'. Comparar en crudo dejaba fuera a
// la mitad, así que todo el módulo compara por aquí.
export function normalizarCriticidad(criticidad: string): string {
  return criticidad.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export function etiquetaCriticidad(criticidad: string): string {
  if (esCriticidadAlta(criticidad)) return 'Crítica'
  if (normalizarCriticidad(criticidad) === 'media') return 'Atención'
  return 'Informativa'
}

// Nombre de la variable que disparó la alerta. Las de sensores traen el tipo
// del sensor («Temperatura», «Humedad»); las del motor de producción usan un
// código propio (HU-27 mortalidad, HU-28 agua baja, cámara del galpón).
const TIPOS_DE_ALERTA: Record<string, string> = {
  mortalidad: 'Mortalidad',
  agua_baja: 'Consumo de agua',
  vision_pollo_inmovil: 'Aves inmóviles',
}

export function etiquetaTipoAlerta(tipo: string): string {
  const conocido = TIPOS_DE_ALERTA[normalizarCriticidad(tipo)]
  if (conocido) return conocido
  const limpio = tipo.replace(/_/g, ' ').trim()
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : 'Alerta'
}

// Unidad en que viene la lectura, según la variable.
export function unidadAlerta(tipo: string): string {
  const normalizado = normalizarCriticidad(tipo)
  if (normalizado.includes('temp')) return '°C'
  if (normalizado.includes('hum')) return '%'
  if (normalizado === 'mortalidad') return '%'
  if (normalizado === 'agua_baja') return 'L'
  if (normalizado.includes('lum') || normalizado.includes('luz')) return 'lx'
  if (normalizado.includes('co2') || normalizado.includes('nh3') || normalizado.includes('amon')) return 'ppm'
  return ''
}

export function conUnidad(valor: number | null, tipo: string): string {
  if (valor === null || valor === undefined) return '—'
  const unidad = unidadAlerta(tipo)
  const numero = valor.toLocaleString('es-CO', { maximumFractionDigits: 1 })
  return unidad ? `${numero} ${unidad}` : numero
}

// HU-22, escenario 1: cuánto se alejó la lectura del límite que cruzó, en
// porcentaje del límite. Positivo si quedó por encima, negativo si por debajo.
export function desviacionAlerta(alerta: Pick<AlertaApi, 'valor_detectado' | 'valor_umbral'>): number | null {
  const { valor_detectado: detectado, valor_umbral: umbral } = alerta
  if (detectado === null || umbral === null || umbral === 0) return null
  return Math.round(((detectado - umbral) / Math.abs(umbral)) * 1000) / 10
}

export function textoDesviacion(desviacion: number | null): string {
  if (desviacion === null) return '—'
  const signo = desviacion > 0 ? '+' : ''
  return `${signo}${desviacion.toLocaleString('es-CO', { maximumFractionDigits: 1 })} %`
}

// HU-22, escenario 2: el operario confirma que leyó la alerta («la toma») antes
// de poder cerrarla como atendida.
export function requiereConfirmarLectura(estado: EstadoAlerta, esOperario: boolean): boolean {
  return esOperario && estado === 'abierta'
}

// HU-24, escenario 2: sin comentario no hay cierre.
export const MENSAJE_CIERRE_SIN_COMENTARIO = 'El cierre requiere comentario'
