import type { ConsumoDiario } from '@features/consumos-diarios/api/consumosDiarios'
import { formatearPeso } from '@features/guia-crecimiento/model/proyeccion'
import type { EventoSanitario, Mortalidad, Pesaje, TipoRegistro } from './bitacora'

export type VistaBitacora = 'resumen' | TipoRegistro | 'consumo'

export type ResumenBitacora = {
  ultimoPeso: Pesaje | undefined
  alimentoKg: number
  aguaLitros: number
  avesMuertas: number
  totalRegistros: number
}

export type FilaRegistro = {
  id: number
  fecha: string
  principal: string
  detalle: string
  tieneFoto?: boolean
  puedeFinalizar?: boolean
  // Caso sanitario raíz: se puede consultar su evolución (HU-57, escenario 2).
  esCaso?: boolean
  // Nombre de quien hizo el registro (HU-27, escenario 3).
  registradoPor?: string
  // Pesaje fuera de la curva objetivo (HU-26, escenario 2): se pinta en rojo.
  fueraDeCurva?: boolean
  recomendacion?: string
}

// HU-26: desviación del peso real frente al objetivo de su semana. Más de
// ±7 % se considera desviación significativa.
export const TOLERANCIA_PESO_PCT = 7

export function desviacionPeso(pesoG: number, objetivoG: number | null): number | null {
  if (objetivoG === null || !Number.isFinite(objetivoG) || objetivoG <= 0 || !Number.isFinite(pesoG)) return null
  return Math.round(((pesoG - objetivoG) / objetivoG) * 1000) / 10
}

export function recomendacionPeso(desviacion: number | null): string | undefined {
  if (desviacion === null || Math.abs(desviacion) <= TOLERANCIA_PESO_PCT) return undefined
  return desviacion < 0
    ? 'Por debajo de la curva: revisa la ración, los comederos, el agua y la temperatura del galpón.'
    : 'Por encima de la curva: revisa la ración servida y vigila problemas de patas y golpe de calor.'
}

export type EventoRecienteBitacora = {
  clave: string
  tipo: Exclude<VistaBitacora, 'resumen'>
  etiqueta: string
  fecha: string
  principal: string
  detalle: string
  tono: 'primario' | 'peligro' | 'info' | 'ok'
}

export type SaludCicloLote = {
  diasCiclo: number
  progresoCicloPct: number
  avesVivas: number
  supervivenciaPct: number
  tonoSupervivencia: 'ok' | 'alerta' | 'peligro'
}

const DIAS_CICLO_REFERENCIA = 42

export function filtrarRegistrosPorLote<T extends { lote_id: number }>(
  registros: T[],
  loteId: number | null,
) {
  return registros.filter((registro) => registro.lote_id === loteId)
}

export function calcularResumenBitacora(
  pesajes: Pesaje[],
  mortalidad: Mortalidad[],
  sanitarios: EventoSanitario[],
  consumos: ConsumoDiario[],
): ResumenBitacora {
  return {
    ultimoPeso: pesajes[0],
    alimentoKg: consumos.reduce((total, consumo) => total + Number(consumo.alimento_kg ?? 0), 0),
    aguaLitros: consumos.reduce((total, consumo) => total + Number(consumo.agua_litros ?? 0), 0),
    avesMuertas: mortalidad.reduce((total, registro) => total + registro.cantidad_aves, 0),
    totalRegistros: pesajes.length + mortalidad.length + sanitarios.length + consumos.length,
  }
}

export function calcularSaludCicloLote(
  fechaIngreso: string,
  cantidadInicial: number,
  avesMuertas: number,
  hoy: Date = new Date(),
): SaludCicloLote {
  const inicio = new Date(`${fechaIngreso.slice(0, 10)}T12:00:00`)
  const msPorDia = 86_400_000
  const diferencia = Number.isNaN(inicio.getTime())
    ? 1
    : Math.floor((hoy.getTime() - inicio.getTime()) / msPorDia) + 1
  const diasCiclo = Math.max(1, diferencia)
  const progresoCicloPct = Math.min(100, Math.max(4, Math.round((diasCiclo / DIAS_CICLO_REFERENCIA) * 100)))
  const avesVivas = Math.max(0, cantidadInicial - avesMuertas)
  const supervivenciaPct =
    cantidadInicial > 0
      ? Math.max(0, Math.min(100, Number(((avesVivas / cantidadInicial) * 100).toFixed(1))))
      : 100
  const tonoSupervivencia =
    supervivenciaPct >= 96 ? 'ok' : supervivenciaPct >= 92 ? 'alerta' : 'peligro'

  return {
    diasCiclo,
    progresoCicloPct,
    avesVivas,
    supervivenciaPct,
    tonoSupervivencia,
  }
}

export function crearFilasRegistro(
  vista: VistaBitacora,
  pesajes: Pesaje[],
  mortalidad: Mortalidad[],
  sanitarios: EventoSanitario[],
): FilaRegistro[] {
  if (vista === 'peso') {
    return pesajes.map((registro) => {
      const desviacion = desviacionPeso(registro.peso_promedio_g, registro.peso_objetivo_g)
      const partes: string[] = []
      if (desviacion !== null && registro.peso_objetivo_g !== null) {
        const signo = desviacion > 0 ? '+' : ''
        partes.push(`Objetivo ${formatearPeso(registro.peso_objetivo_g)} · ${signo}${desviacion.toLocaleString('es-CO')} %`)
      }
      partes.push(registro.observaciones || (partes.length ? '' : 'Sin observaciones'))
      const recomendacion = recomendacionPeso(desviacion)
      return {
        id: registro.id,
        fecha: registro.fecha,
        principal: formatearPeso(registro.peso_promedio_g),
        detalle: partes.filter(Boolean).join(' · '),
        ...(recomendacion ? { fueraDeCurva: true, recomendacion } : {}),
      }
    })
  }

  if (vista === 'mortalidad') {
    return mortalidad.map((registro) => ({
      id: registro.id,
      fecha: registro.fecha,
      principal: `${registro.cantidad_aves} aves`,
      detalle: registro.causa_presuntiva || 'Sin causa registrada',
      tieneFoto: Boolean(registro.foto_mime_type),
      ...(registro.usuario?.nombre_completo ? { registradoPor: registro.usuario.nombre_completo } : {}),
    }))
  }

  if (vista === 'sanitario') {
    return sanitarios.map((registro) => {
      const partes: string[] = []
      if (registro.evento_padre_id) {
        partes.push(`Seguimiento de caso #${registro.evento_padre_id}`)
      } else if (registro.estado === 'finalizado') {
        partes.push('Caso finalizado')
      } else if ((registro._count?.seguimientos ?? 0) > 0) {
        const n = registro._count?.seguimientos ?? 0
        partes.push(`${n} ${n === 1 ? 'seguimiento' : 'seguimientos'}`)
      }
      if (registro.producto || registro.diagnostico) {
        partes.push(registro.producto || registro.diagnostico || '')
      }
      if (registro.cantidad_insumo) {
        const unidad = registro.insumo?.unidad_medida ? ` ${registro.insumo.unidad_medida}` : ''
        partes.push(`-${Number(registro.cantidad_insumo).toLocaleString('es-CO')}${unidad} bodega`)
      }
      return {
        id: registro.id,
        fecha: registro.fecha,
        principal: registro.tipo,
        detalle: partes.join(' · ') || 'Sin detalle',
        puedeFinalizar: !registro.evento_padre_id && registro.estado !== 'finalizado',
        esCaso: !registro.evento_padre_id,
      }
    })
  }

  return []
}

export function crearActividadReciente(
  pesajes: Pesaje[],
  mortalidad: Mortalidad[],
  sanitarios: EventoSanitario[],
  consumos: ConsumoDiario[],
  limite = 6,
): EventoRecienteBitacora[] {
  const eventos: Array<EventoRecienteBitacora & { ordenId: number }> = [
    ...pesajes.map((item) => ({
      clave: `peso-${item.id}`,
      tipo: 'peso' as const,
      etiqueta: 'Pesaje',
      fecha: item.fecha,
      principal: formatearPeso(item.peso_promedio_g),
      detalle: item.observaciones || 'Control de crecimiento',
      tono: 'primario' as const,
      ordenId: item.id,
    })),
    ...mortalidad.map((item) => ({
      clave: `mortalidad-${item.id}`,
      tipo: 'mortalidad' as const,
      etiqueta: 'Mortalidad',
      fecha: item.fecha,
      principal: `${item.cantidad_aves.toLocaleString('es-CO')} ${item.cantidad_aves === 1 ? 'ave' : 'aves'}`,
      detalle: item.causa_presuntiva || 'Sin causa registrada',
      tono: 'peligro' as const,
      ordenId: item.id,
    })),
    ...sanitarios.map((item) => ({
      clave: `sanitario-${item.id}`,
      tipo: 'sanitario' as const,
      etiqueta: 'Sanidad',
      fecha: item.fecha,
      principal: item.tipo,
      detalle: item.producto || item.diagnostico || 'Evento sanitario registrado',
      tono: 'info' as const,
      ordenId: item.id,
    })),
    ...consumos.map((item) => {
      const partes: string[] = []
      if (item.alimento_kg !== null) partes.push(`${Number(item.alimento_kg).toLocaleString('es-CO')} kg`)
      if (item.agua_litros !== null) partes.push(`${Number(item.agua_litros).toLocaleString('es-CO')} L`)
      return {
        clave: `consumo-${item.id}`,
        tipo: 'consumo' as const,
        etiqueta: 'Consumo',
        fecha: item.fecha,
        principal: partes.length ? partes.join(' · ') : 'Consumo diario',
        detalle: item.tipo_alimento?.nombre || 'Alimento y agua diaria',
        tono: 'ok' as const,
        ordenId: item.id,
      }
    }),
  ]

  return eventos
    .sort((a, b) => {
      const fechaCmp = b.fecha.slice(0, 10).localeCompare(a.fecha.slice(0, 10))
      if (fechaCmp !== 0) return fechaCmp
      return b.ordenId - a.ordenId
    })
    .slice(0, limite)
    .map((item): EventoRecienteBitacora => ({
      clave: item.clave,
      tipo: item.tipo,
      etiqueta: item.etiqueta,
      fecha: item.fecha,
      principal: item.principal,
      detalle: item.detalle,
      tono: item.tono,
    }))
}
