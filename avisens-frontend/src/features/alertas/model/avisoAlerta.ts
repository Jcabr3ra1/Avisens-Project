import type { Notificacion } from '@features/notificaciones/api/notificaciones'

// HU-22, escenario 1: cuando el motor crea una alerta, el backend le deja una
// notificación de tipo «alerta» al operario del galpón. La web la recoge en el
// sondeo y avisa con sonido y con un mensaje del color de su criticidad.

// Notificaciones de alerta que llegaron después de la última que ya se avisó.
// Solo las no leídas: si el operario ya la vio desde la campana, no se repite.
export function alertasNuevas(notificaciones: Notificacion[], ultimoIdAvisado: number): Notificacion[] {
  return notificaciones
    .filter((notificacion) => (
      notificacion.tipo === 'alerta'
      && !notificacion.leida
      && notificacion.id > ultimoIdAvisado
    ))
    .sort((a, b) => a.id - b.id)
}

// El backend titula «Alerta crítica» las de criticidad alta y «Alerta por
// revisar» las demás (alertas.service, notificarNuevaAlerta).
export function esAvisoCritico(notificacion: Pick<Notificacion, 'titulo'>): boolean {
  return notificacion.titulo.toLowerCase().includes('crítica')
}

// La más reciente de la lista: desde ahí se cuentan las nuevas.
export function ultimoId(notificaciones: Notificacion[]): number {
  return notificaciones.reduce((maximo, notificacion) => Math.max(maximo, notificacion.id), 0)
}
