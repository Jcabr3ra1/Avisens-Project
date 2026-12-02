import { useCallback, useEffect, useState } from 'react'
import { listarLotes, type Lote } from '@features/lotes/api/lotes'
import { listarConsumosDiarios, type ConsumoDiario } from '@features/consumos-diarios/api/consumosDiarios'
import { calcularIndicadores } from '@features/indicadores/api/indicadores'
import { getRol } from '@shared/api'
import { puedeRecalcularLote } from '@shared/auth/permisos'
import { mensajeDeError } from '@shared/utils/errores'
import { actualizarEventoSanitario, actualizarMortalidad, actualizarPesaje, crearEventoSanitario, crearMortalidad, crearPesaje, eliminarEventoSanitario, eliminarMortalidad, eliminarPesaje, finalizarCasoSanitario, listarEventosSanitarios, listarMortalidad, listarPesajes } from '../api/bitacora'

// Tras guardar un registro se piden los indicadores del lote al momento, solo
// si el rol puede hacerlo; al Operario se los recalcula el job nocturno.
function recalcularIndicadores(loteId: number) {
  if (!puedeRecalcularLote(getRol())) return
  void calcularIndicadores(loteId).catch(() => null)
}
import type { EventoSanitario, Mortalidad, Pesaje, TipoRegistro } from '../model/bitacora'

export function useBitacora() {
  const [lotes, setLotes] = useState<Lote[]>([])
  const [pesajes, setPesajes] = useState<Pesaje[]>([])
  const [mortalidad, setMortalidad] = useState<Mortalidad[]>([])
  const [sanitarios, setSanitarios] = useState<EventoSanitario[]>([])
  const [consumos, setConsumos] = useState<ConsumoDiario[]>([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  const recargar = useCallback(async () => {
    setCargando(true)
    setError('')

    const [resultadoLotes, resultadoPesajes, resultadoMortalidad, resultadoSanitarios, resultadoConsumos] = await Promise.allSettled([
      listarLotes(),
      listarPesajes(),
      listarMortalidad(),
      listarEventosSanitarios(),
      listarConsumosDiarios(),
    ])

    if (resultadoLotes.status === 'fulfilled') {
      setLotes(resultadoLotes.value.filter((lote) => lote.estado === 'activo'))
    } else {
      setLotes([])
      setError(mensajeDeError(resultadoLotes.reason, 'No se pudieron cargar los lotes activos.'))
    }

    if (resultadoPesajes.status === 'fulfilled') setPesajes(resultadoPesajes.value)
    if (resultadoMortalidad.status === 'fulfilled') setMortalidad(resultadoMortalidad.value)
    if (resultadoSanitarios.status === 'fulfilled') setSanitarios(resultadoSanitarios.value)
    if (resultadoConsumos.status === 'fulfilled') setConsumos(resultadoConsumos.value)

    if (
      resultadoLotes.status === 'fulfilled' &&
      [resultadoPesajes, resultadoMortalidad, resultadoSanitarios, resultadoConsumos].some(
        (resultado) => resultado.status === 'rejected',
      )
    ) {
      setError('Algunos registros no se pudieron cargar. El lote activo sigue disponible.')
    }

    setCargando(false)
  }, [])

  useEffect(() => {
    void recargar()
  }, [recargar])

  const crear = async (tipo: TipoRegistro, datos: object) => {
    if (tipo === 'peso') {
      const registro = await crearPesaje(datos)
      setPesajes((actuales) => [registro, ...actuales])
      if (registro?.lote_id) recalcularIndicadores(registro.lote_id)
      return registro
    } else if (tipo === 'mortalidad') {
      const registro = await crearMortalidad(datos)
      setMortalidad((actuales) => [registro, ...actuales])
      if (registro?.lote_id) recalcularIndicadores(registro.lote_id)
      return registro
    } else {
      const registro = await crearEventoSanitario(datos)
      setSanitarios((actuales) => [registro, ...actuales])
      return registro
    }
  }

  const actualizar = async (tipo: TipoRegistro, id: number, datos: object) => {
    if (tipo === 'peso') {
      const registro = await actualizarPesaje(id, datos)
      setPesajes((actuales) => actuales.map((item) => (item.id === id ? registro : item)))
      if (registro?.lote_id) recalcularIndicadores(registro.lote_id)
      return registro
    } else if (tipo === 'mortalidad') {
      const registro = await actualizarMortalidad(id, datos)
      setMortalidad((actuales) => actuales.map((item) => (item.id === id ? registro : item)))
      if (registro?.lote_id) recalcularIndicadores(registro.lote_id)
      return registro
    } else {
      const registro = await actualizarEventoSanitario(id, datos)
      setSanitarios((actuales) => actuales.map((item) => (item.id === id ? registro : item)))
      return registro
    }
  }

  const marcarFotoMortalidad = useCallback((id: number, mimeType: string | null) => {
    setMortalidad((actuales) =>
      actuales.map((item) => (item.id === id ? { ...item, foto_mime_type: mimeType } : item)),
    )
  }, [])

  const eliminar = async (tipo: TipoRegistro, id: number) => {
    if (tipo === 'peso') {
      const loteId = pesajes.find((item) => item.id === id)?.lote_id
      await eliminarPesaje(id)
      setPesajes((actuales) => actuales.filter((registro) => registro.id !== id))
      if (loteId) recalcularIndicadores(loteId)
    } else if (tipo === 'mortalidad') {
      const loteId = mortalidad.find((item) => item.id === id)?.lote_id
      await eliminarMortalidad(id)
      setMortalidad((actuales) => actuales.filter((registro) => registro.id !== id))
      if (loteId) recalcularIndicadores(loteId)
    } else {
      await eliminarEventoSanitario(id)
      setSanitarios((actuales) => actuales.filter((registro) => registro.id !== id))
    }
  }

  const finalizarSanitario = useCallback(async (id: number, observaciones_cierre?: string) => {
    const actualizado = await finalizarCasoSanitario(
      id,
      observaciones_cierre ? { observaciones_cierre } : {},
    )
    setSanitarios((actuales) =>
      actuales.map((item) => (item.id === id ? actualizado : item)),
    )
    return actualizado
  }, [])

  return { lotes, pesajes, mortalidad, sanitarios, consumos, cargando, error, recargar, crear, actualizar, eliminar, marcarFotoMortalidad, finalizarSanitario }
}
