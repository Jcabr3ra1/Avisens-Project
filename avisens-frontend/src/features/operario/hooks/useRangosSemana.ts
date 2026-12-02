import { useEffect, useState } from 'react'
import { listarUmbrales } from '@features/galpones/api/umbrales'
import type { UmbralRango } from '../model/rangosSemana'

// Umbrales vigentes del galpón que el operario tiene abierto (HU-52). Si la
// consulta falla la tarjeta solo dice que no hay rangos: no bloquea el inicio.
export function useRangosSemana(galponId: number | null) {
  const [umbrales, setUmbrales] = useState<UmbralRango[]>([])
  const [cargando, setCargando] = useState(false)

  useEffect(() => {
    if (galponId === null) {
      setUmbrales([])
      return
    }
    let vigente = true
    setCargando(true)
    void listarUmbrales({ galpon_id: galponId })
      .then((lista) => {
        if (vigente) setUmbrales(lista)
      })
      .catch(() => {
        if (vigente) setUmbrales([])
      })
      .finally(() => {
        if (vigente) setCargando(false)
      })
    return () => {
      vigente = false
    }
  }, [galponId])

  return { umbrales, cargando }
}
