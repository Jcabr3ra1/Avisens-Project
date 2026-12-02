// HU-14, escenario 3: una sesión sin actividad por más de 30 minutos se
// cierra por seguridad y el usuario vuelve a ingresar sus credenciales.
export const MINUTOS_INACTIVIDAD = 30
export const LIMITE_INACTIVIDAD_MS = MINUTOS_INACTIVIDAD * 60_000

// La última actividad se guarda en localStorage para que todas las pestañas
// abiertas compartan el mismo reloj: trabajar en una no deja vencer la otra.
export const CLAVE_ULTIMA_ACTIVIDAD = 'avisens.ultimaActividad'

export function sesionVencida(ultimaActividad: number, ahora: number, limiteMs = LIMITE_INACTIVIDAD_MS): boolean {
  if (!Number.isFinite(ultimaActividad) || ultimaActividad <= 0) return false
  return ahora - ultimaActividad > limiteMs
}

export function leerUltimaActividad(): number {
  try {
    return Number(window.localStorage.getItem(CLAVE_ULTIMA_ACTIVIDAD)) || 0
  } catch {
    return 0
  }
}

export function guardarUltimaActividad(momento: number): void {
  try {
    window.localStorage.setItem(CLAVE_ULTIMA_ACTIVIDAD, String(momento))
  } catch {
    // Sin almacenamiento (modo privado estricto): cada pestaña lleva su reloj.
  }
}
