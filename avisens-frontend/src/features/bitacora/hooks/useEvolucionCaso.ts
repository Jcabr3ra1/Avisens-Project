import { useEffect, useState } from 'react'
import { mensajeDeError } from '@shared/utils/errores'
import { listarSeguimientosSanitarios } from '../api/bitacora'
import { evolucionDelCaso, type EventoSanitario, type PasoEvolucion } from '../model/bitacora'

// HU-57, escenario 2: trae los seguimientos del caso desde el backend y arma
// su línea de tiempo para consultar la evolución de las aves.
export function useEvolucionCaso(caso: EventoSanitario | null) {
  const [pasos, setPasos] = useState<PasoEvolucion[]>([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!caso) return
    let vigente = true
    setCargando(true)
    setError('')
    void listarSeguimientosSanitarios(caso.id)
      .then((seguimientos) => {
        if (vigente) setPasos(evolucionDelCaso(caso, seguimientos))
      })
      .catch((err) => {
        if (vigente) setError(mensajeDeError(err, 'No se pudo cargar la evolución del caso.'))
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })
    return () => {
      vigente = false
    }
  }, [caso])

  return { pasos, cargando, error }
}
