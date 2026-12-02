import type { ProspectoDetalle, RespuestaProspecto } from '../api/prospectos'

export function contextoComercial(detalle: ProspectoDetalle): Array<{ etiqueta: string; valor: string }> {
  const presupuesto = detalle.respuestas?.find((respuesta) => /presupuesto/i.test(respuesta.pregunta_texto ?? ''))?.respuesta_texto
  return [
    { etiqueta: 'Conectividad', valor: detalle.conectividad_comercial || (detalle.conectividad_limitada ? 'Limitada' : 'Sin dato') },
    { etiqueta: 'Energía', valor: detalle.energia_comercial || 'Sin dato' },
    { etiqueta: 'Viabilidad técnica', valor: detalle.viabilidad_tecnica || 'Sin dato' },
    { etiqueta: 'Intención de compra', valor: detalle.intencion_comercial || 'Sin dato' },
    { etiqueta: 'Plazo de compra', valor: detalle.plazo_comercial || 'Sin dato' },
    { etiqueta: 'Presupuesto', valor: presupuesto || 'Sin dato' },
    { etiqueta: 'Urgencia', valor: detalle.senal_caliente ? 'Señal de interés urgente' : 'Sin señal registrada' },
  ]
}

export function agruparRespuestas(respuestas: RespuestaProspecto[]) {
  const grupos = new Map<string, RespuestaProspecto[]>()
  for (const respuesta of respuestas) {
    const nombre = respuesta.bloque || 'Sin bloque'
    grupos.set(nombre, [...(grupos.get(nombre) ?? []), respuesta])
  }
  return [...grupos].map(([nombre, respuestas]) => ({ nombre, respuestas }))
}
