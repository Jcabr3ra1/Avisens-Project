import { api } from '@shared/api'
import { listarTodasLasPaginas } from '@shared/api/paginacion'
import type { CredencialesIniciales, PaginatedResponse } from '@shared/api'

export type EstadoProspecto =
  | 'nuevo'
  | 'en_proceso'
  | 'calificado'
  | 'asignado'
  | 'cerrado'
  | 'abandonado'
  | 'cancelado'
  | 'pqrs'
  | 'consulta_atendida'
  | 'sin_consentimiento'

export interface Prospecto {
  id: number
  sesion_id: string
  nombre: string | null
  nombre_granja: string | null
  tipo_documento: string | null
  documento: string | null
  municipio: string | null
  departamento: string | null
  numero_galpones: number | null
  area_granja_m2: number | null
  area_galpon_m2: number | null
  rol_prospecto: string | null
  tipo_produccion: string | null
  telefono: string | null
  whatsapp_id: string | null
  email: string | null
  canal_origen: string | null
  contacto_decisor: string | null
  fecha_callback: string | null
  puntaje_total: number | null
  clasificacion: string | null
  accion_siguiente: string | null
  senal_caliente: boolean
  conectividad_limitada: boolean
  intencion_comercial?: string | null
  plazo_comercial?: string | null
  conectividad_comercial?: string | null
  energia_comercial?: string | null
  viabilidad_tecnica: string | null
  estado: EstadoProspecto
  pregunta_actual: string | null
  ultima_pregunta: string | null
  asesor_asignado_id: number | null
  consentimiento_habeas_data: boolean
  fecha_inicio: string
  ultima_actividad: string
  fecha_finalizacion: string | null
  resultado_cierre: string | null
  motivo_cierre?: string | null
}

export interface RespuestaProspecto {
  id: number
  prospecto_id: number
  bloque: string | null
  codigo_pregunta: string | null
  pregunta_texto: string | null
  respuesta_texto: string | null
  puntaje_obtenido: number | null
  fecha_respuesta: string
}

export interface AsesorDeProspecto {
  id: number
  nombre_completo: string
  email: string
}

export type ProspectoDetalle = Prospecto & {
  respuestas: RespuestaProspecto[]
  asesor: AsesorDeProspecto | null
  pregunta_pendiente?: { codigo: string; bloque: string; texto: string } | null
  interacciones?: Array<{ id: number; tipo: string | null; mensaje: string | null; fecha_hora: string }>
}

export interface ProspectosQuery {
  fecha_desde?: string
  fecha_hasta?: string
  puntaje_min?: number
  puntaje_max?: number
  clasificacion?: string
  estado?: EstadoProspecto
  sin_asignar?: boolean
  incluir_todos_estados?: boolean
  page?: number
  limit?: number
}

export async function listarProspectos(
  query: ProspectosQuery = {},
): Promise<PaginatedResponse<Prospecto>> {
  const { data } = await api.get<PaginatedResponse<Prospecto>>('/prospectos', {
    params: { page: 1, limit: 100, ...query },
  })
  return data
}

export async function listarTodosLosProspectos(
  query: Omit<ProspectosQuery, 'page' | 'limit'> = {},
): Promise<Prospecto[]> {
  return listarTodasLasPaginas<Prospecto>('/prospectos', query)
}

export async function obtenerProspecto(id: number): Promise<ProspectoDetalle> {
  const { data } = await api.get<ProspectoDetalle>(`/prospectos/${id}`)
  return data
}

export async function asignarAsesor(
  id: number,
  asesorId: number,
): Promise<Prospecto> {
  const { data } = await api.patch<Prospecto>(`/prospectos/${id}/asignar`, {
    asesor_id: asesorId,
  })
  return data
}

export async function exportarProspectosCsv(
  query: ProspectosQuery = {},
): Promise<Blob> {
  const { data } = await api.get('/prospectos/exportar', {
    params: query,
    responseType: 'blob',
  })
  return data as Blob
}

export interface ConvertirProspectoPayload {
  nombre_completo: string
  cedula: string
  username?: string
  email?: string | null
  password?: string
  telefono?: string
  organizacion_nombre?: string
  organizacion_nit: string
  organizacion_plan: string
  granja_nombre: string
  granja_municipio?: string
}

export interface ProspectoConvertido {
  credenciales_iniciales: CredencialesIniciales
  prospecto: { id: number; estado: string; resultado_cierre: string }
  usuario: {
    id: number
    nombre_completo: string
    username: string
    email: string | null
    organizacion: { id: number; nombre: string }
  }
}

export async function convertirProspecto(
  id: number,
  payload: ConvertirProspectoPayload,
): Promise<ProspectoConvertido> {
  const datos = { ...payload }
  delete datos.username
  delete datos.password
  const { data } = await api.post<ProspectoConvertido>(
    `/prospectos/${id}/convertir`,
    datos,
  )
  return data
}

export interface CerrarProspectoPayload {
  resultado: 'ganado' | 'perdido'
  motivo?: string
  usuario_id?: number
}

export async function cerrarProspecto(
  id: number,
  payload: CerrarProspectoPayload,
): Promise<Prospecto> {
  const { data } = await api.patch<Prospecto>(`/prospectos/${id}/cerrar`, payload)
  return data
}

export async function eliminarProspecto(id: number, confirmacion: string): Promise<void> {
  await api.delete(`/prospectos/${id}`, { data: { confirmacion } })
}

export async function reactivarProspecto(id: number): Promise<ProspectoDetalle> {
  const { data } = await api.patch<ProspectoDetalle>(`/prospectos/${id}/reactivar`)
  return data
}
