import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { listarUsuarios } from '@features/usuarios/api/usuarios'
import type { Usuario } from '@shared/api'
import { useRefetchOnFocus } from '@shared/hooks/useRefetchOnFocus'
import { mensajeDeError } from '@shared/utils/errores'
import { descargarBlob, nombreConFecha } from '@shared/utils/descargas'
import { crearLibroXlsx, TIPO_XLSX } from '@shared/utils/xlsx'
import {
  asignarAsesor,
  reactivarProspecto,
  cerrarProspecto,
  convertirProspecto,
  eliminarProspecto,
  listarTodosLosProspectos,
  type ConvertirProspectoPayload,
} from '../api/prospectos'
import { asesoresPosibles } from '../model/asesores'
import { hojaDeProspectos } from '../model/prospectosExcel'
import { aProspectoVista, type ProspectoVista } from '../model/prospectoVista'

export function useProspectos() {
  const [prospectos, setProspectos] = useState<ProspectoVista[]>([])
  const [asesores, setAsesores] = useState<Usuario[]>([])
  const [cargando, setCargando] = useState(true)
  const [asignandoId, setAsignandoId] = useState<number | null>(null)
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState('')
  const montado = useRef(true)

  useEffect(() => {
    montado.current = true
    return () => {
      montado.current = false
    }
  }, [])

  const cargar = useCallback(async (silencioso = false) => {
    if (!silencioso) setCargando(true)
    setError('')

    try {
      const lista = await listarTodosLosProspectos({ incluir_todos_estados: true })
      if (montado.current) setProspectos(lista.map(aProspectoVista))
    } catch {
      if (montado.current && !silencioso) setError('No se pudieron cargar los prospectos.')
    } finally {
      if (montado.current && !silencioso) setCargando(false)
    }

    try {
      const usuarios = await listarUsuarios()
      if (montado.current) setAsesores(asesoresPosibles(usuarios))
    } catch {
      if (montado.current && !silencioso) setAsesores([])
    }
  }, [])

  useEffect(() => {
    void cargar()
  }, [cargar])

  useRefetchOnFocus(() => {
    void cargar(true)
  })

  const asignar = useCallback(async (prospectoId: number, asesorId: number) => {
    setAsignandoId(prospectoId)
    try {
      const actualizado = await asignarAsesor(prospectoId, asesorId)
      setProspectos((actuales) => actuales.map((prospecto) => (
        prospecto.id === prospectoId
          ? { ...prospecto, asesorId: actualizado.asesor_asignado_id }
          : prospecto
      )))
      toast.success('Asesor asignado')
      return true
    } catch (problema) {
      toast.error(mensajeDeError(problema, 'No se pudo asignar el asesor.'))
      return false
    } finally {
      if (montado.current) setAsignandoId(null)
    }
  }, [])

  const exportar = useCallback(async (lista: readonly ProspectoVista[]) => {
    setExportando(true)
    try {
      const libro = crearLibroXlsx([hojaDeProspectos(lista)])
      descargarBlob(new Blob([libro], { type: TIPO_XLSX }), nombreConFecha('prospectos', 'xlsx'))
      toast.success('Exportación descargada')
    } catch (problema) {
      toast.error(mensajeDeError(problema, 'No se pudo exportar la lista.'))
    } finally {
      if (montado.current) setExportando(false)
    }
  }, [])

  const convertir = useCallback(async (
    prospectoId: number,
    payload: ConvertirProspectoPayload,
  ) => {
    const resultado = await convertirProspecto(prospectoId, payload)
    await cargar(true)
    toast.success(
      `${resultado.usuario.nombre_completo} ya es cliente · ${resultado.usuario.organizacion.nombre}`,
    )
    return resultado
  }, [cargar])

  const descartar = useCallback(async (prospectoId: number, motivo: string) => {
    try {
      await cerrarProspecto(prospectoId, { resultado: 'perdido', motivo })
      await cargar(true)
      toast.success('Prospecto marcado como perdido')
      return true
    } catch (problema) {
      toast.error(mensajeDeError(problema, 'No se pudo marcar el prospecto como perdido.'))
      return false
    }
  }, [cargar])

  const reactivar = useCallback(async (prospectoId: number) => {
    try {
      const actualizado = await reactivarProspecto(prospectoId)
      if (montado.current) setProspectos((actuales) => actuales.map((prospecto) => prospecto.id === prospectoId ? aProspectoVista(actualizado) : prospecto))
      toast.success('Flujo reactivado desde la última pregunta. Contacta al prospecto para que continúe.')
      return true
    } catch (problema) {
      toast.error(mensajeDeError(problema, 'No se pudo reactivar el prospecto.'))
      return false
    }
  }, [])

  const eliminar = useCallback(async (prospectoId: number, confirmacion: string) => {
    await eliminarProspecto(prospectoId, confirmacion)
    if (montado.current) {
      setProspectos((actuales) => actuales.filter((prospecto) => prospecto.id !== prospectoId))
      toast.success('Prospecto eliminado')
    }
  }, [])

  return {
    prospectos, asesores, cargando, asignandoId, exportando, error,
    recargar: cargar, asignar, exportar, convertir, descartar, eliminar, reactivar,
  }
}
