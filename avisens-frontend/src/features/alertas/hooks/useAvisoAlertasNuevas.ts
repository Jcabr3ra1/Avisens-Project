import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { listarNotificaciones } from '@features/notificaciones/api/notificaciones'
import { alertasNuevas, esAvisoCritico, ultimoId } from '../model/avisoAlerta'

// Cada cuánto se revisa si llegó una alerta. La HU-22 pide avisar en menos de
// 60 segundos desde que el sistema detecta la desviación.
const INTERVALO_MS = 30_000

// Aviso sonoro corto con Web Audio, sin archivos de sonido: dos tonos agudos
// para una crítica, uno más grave para las demás. Si el navegador no deja
// reproducir (sin interacción previa o sin soporte), queda el aviso visual.
function sonarAviso(critico: boolean) {
  try {
    const Contexto = window.AudioContext
      ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Contexto) return
    const contexto = new Contexto()
    const tonos = critico ? [880, 0, 880] : [587]
    let inicio = contexto.currentTime
    for (const frecuencia of tonos) {
      if (frecuencia > 0) {
        const oscilador = contexto.createOscillator()
        const volumen = contexto.createGain()
        oscilador.type = 'sine'
        oscilador.frequency.value = frecuencia
        volumen.gain.setValueAtTime(0.0001, inicio)
        volumen.gain.exponentialRampToValueAtTime(0.25, inicio + 0.02)
        volumen.gain.exponentialRampToValueAtTime(0.0001, inicio + 0.22)
        oscilador.connect(volumen).connect(contexto.destination)
        oscilador.start(inicio)
        oscilador.stop(inicio + 0.24)
      }
      inicio += 0.28
    }
    window.setTimeout(() => void contexto.close().catch(() => undefined), (inicio - contexto.currentTime) * 1000 + 200)
  } catch {
    // Sin sonido: el aviso visual sigue saliendo.
  }
}

// Revisa cada 30 s las notificaciones del usuario y avisa, con sonido y con un
// mensaje del color de su criticidad, de cada alerta nueva. La primera
// revisión solo marca desde dónde contar: lo que ya estaba no suena.
export function useAvisoAlertasNuevas(activo: boolean) {
  const navigate = useNavigate()
  const ultimoAvisado = useRef<number | null>(null)

  useEffect(() => {
    if (!activo) return
    let vigente = true

    async function revisar() {
      if (document.hidden) return
      try {
        const lista = await listarNotificaciones({ limit: 20 })
        if (!vigente) return
        if (ultimoAvisado.current === null) {
          ultimoAvisado.current = ultimoId(lista)
          return
        }
        const nuevas = alertasNuevas(lista, ultimoAvisado.current)
        if (nuevas.length === 0) return
        ultimoAvisado.current = ultimoId(nuevas)
        const hayCritica = nuevas.some(esAvisoCritico)
        sonarAviso(hayCritica)
        for (const nueva of nuevas) {
          const mostrar = esAvisoCritico(nueva) ? toast.error : toast.warning
          mostrar(nueva.titulo, {
            description: nueva.mensaje,
            duration: esAvisoCritico(nueva) ? 15_000 : 8_000,
            action: { label: 'Ver alertas', onClick: () => navigate('/alertas') },
          })
        }
      } catch {
        // Un fallo pasajero del sondeo no debe molestar: se reintenta en 30 s.
      }
    }

    void revisar()
    const id = window.setInterval(() => void revisar(), INTERVALO_MS)
    return () => {
      vigente = false
      window.clearInterval(id)
    }
  }, [activo, navigate])
}
