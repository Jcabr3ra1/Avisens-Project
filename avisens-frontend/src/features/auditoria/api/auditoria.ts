import { api } from '@shared/api/client'
import type { PaginatedResponse } from '@shared/api/types'
import type { FiltrosAuditoria, ListadoAuditoria, OpcionesAuditoria, RegistroAuditoria } from '../model/auditoria'

function parametrosFiltros(filtros: FiltrosAuditoria) {
  return Object.fromEntries(Object.entries(filtros).filter(([, valor]) => valor !== undefined && valor !== ''))
}

export async function listarAuditoria(
  pagina: number,
  limite: number,
  filtros: FiltrosAuditoria = {},
): Promise<ListadoAuditoria> {
  const { data } = await api.get<PaginatedResponse<RegistroAuditoria>>(
    '/auditoria',
    { params: { page: pagina, limit: limite, ...parametrosFiltros(filtros) } },
  )
  return {
    registros: data.data,
    total: data.meta.total,
    pagina: data.meta.page,
    totalPaginas: data.meta.totalPages,
  }
}

export async function opcionesAuditoria(): Promise<OpcionesAuditoria> {
  const { data } = await api.get<OpcionesAuditoria>('/auditoria/opciones')
  return data
}

export async function exportarAuditoria(filtros: FiltrosAuditoria): Promise<Blob> {
  const { data } = await api.get<Blob>('/auditoria/exportar', {
    params: parametrosFiltros(filtros),
    responseType: 'blob',
  })
  return data
}

export async function revisarAuditoria(id: number): Promise<void> {
  await api.post(`/auditoria/${id}/revisar`)
}
