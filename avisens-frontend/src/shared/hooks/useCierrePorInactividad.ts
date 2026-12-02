import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { logout } from '@shared/api/auth'
import {
  guardarUltimaActividad,
  leerUltimaActividad,
  MINUTOS_INACTIVIDAD,
  sesionVencida,
} from '@shared/auth/inactividad'

const EVENTOS_DE_ACTIVIDAD = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'] as const
// No se escribe en localStorage con cada evento: basta con una vez cada 15 s.
const ESCRITURA_MINIMA_MS = 15_000
const REVISION_MS = 30_000

// HU-14, escenario 3: si pasan más de 30 minutos sin actividad, la sesión se
// cierra por seguridad y se piden de nuevo las credenciales. Se revisa cada
// 30 s y también en cuanto el usuario intenta hacer algo después de la pausa.
export function useCierrePorInactividad(activo: boolean) {
  const navigate = useNavigate()

  useEffect(() => {
    if (!activo) return
    let cerrando = false
    let ultimaEscritura = 0

    const cerrarSesion = async () => {
      if (cerrando) return
      cerrando = true
      await logout()
      toast.info(`Tu sesión se cerró tras ${MINUTOS_INACTIVIDAD} minutos sin actividad. Ingresa de nuevo.`)
      navigate('/login', { replace: true })
    }

    const alActuar = () => {
      const ahora = Date.now()
      if (sesionVencida(leerUltimaActividad(), ahora)) {
        void cerrarSesion()
        return
      }
      if (ahora - ultimaEscritura >= ESCRITURA_MINIMA_MS) {
        ultimaEscritura = ahora
        guardarUltimaActividad(ahora)
      }
    }

    const revisar = () => {
      if (sesionVencida(leerUltimaActividad(), Date.now())) void cerrarSesion()
    }

    // Al montar el panel (recién ingresado o al recargar) cuenta como actividad,
    // salvo que la sesión ya esté vencida desde antes.
    if (sesionVencida(leerUltimaActividad(), Date.now())) {
      void cerrarSesion()
      return
    }
    ultimaEscritura = Date.now()
    guardarUltimaActividad(ultimaEscritura)

    EVENTOS_DE_ACTIVIDAD.forEach((evento) => window.addEventListener(evento, alActuar, { passive: true, capture: true }))
    const id = window.setInterval(revisar, REVISION_MS)
    return () => {
      EVENTOS_DE_ACTIVIDAD.forEach((evento) => window.removeEventListener(evento, alActuar, { capture: true }))
      window.clearInterval(id)
    }
  }, [activo, navigate])
}
