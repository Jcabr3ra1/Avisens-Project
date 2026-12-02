// Tipos de las peticiones y respuestas de la API de Avisens.
// Coinciden con los DTOs y los `select` del backend NestJS.

// Forma estándar de un listado paginado del backend: { data, meta }. TODAS las
// rutas de listado (usuarios, granjas, galpones, sensores…)
// devuelven esto — nunca un array plano. Al consumirlas hay que desempaquetar
// `.data`, o el componente reventará al hacer `.filter(...)` sobre el objeto.
export interface PaginatedResponse<T> {
  data: T[]
  meta: {
    total: number
    page: number
    limit: number
    totalPages: number
  }
}

export interface RolResumen {
  id: number
  nombre: string
}

export interface AsignacionGalponResumen {
  id: number
  galpon_id: number
  rol_asignacion: string | null
  galpon: {
    id: number
    nombre: string
    codigo: string
    granja: { id: number; nombre: string }
  }
}

export interface Usuario {
  id: number
  nombre_completo: string
  username: string
  email: string | null
  cedula: string
  telefono: string | null
  activo: boolean
  fecha_creacion: string
  organizacion_id: number | null
  rol: RolResumen
  organizacion: { id: number; nombre: string } | null
  usuarios_galpones?: AsignacionGalponResumen[]
}

// ----- Auth -----

export interface LoginPayload {
  username: string
  password: string
}

export interface UsuarioSesion {
  id: number
  nombre: string
  username: string
  email: string | null
  rol: string
}

export interface LoginSesionResponse {
  requiere_cambio_password: false
  access_token: string
  refresh_token: string
  usuario: UsuarioSesion
}

export interface LoginCambioPasswordResponse {
  requiere_cambio_password: true
  cambio_password_token: string
}

export type LoginResponse = LoginSesionResponse | LoginCambioPasswordResponse

export interface TokensResponse {
  access_token: string
  refresh_token: string
}

// ----- Usuarios -----

export interface CredencialesIniciales {
  username: string
  password_temporal: string
  expira_en: string
}

export interface CrearUsuarioPayload {
  nombre_completo: string
  cedula: string
  username: string
  email?: string | null
  password: string
  telefono?: string
  rol_id: number
  organizacion_id?: number
  organizacion_nombre?: string
  galpon_ids?: number[]
}

// En una edición todos los campos son opcionales: solo se envía lo que cambia.
// `activo` permite reactivar o desactivar la cuenta.
export type ActualizarUsuarioPayload = Partial<
  Omit<CrearUsuarioPayload, 'password' | 'organizacion_id' | 'organizacion_nombre'>
> & {
  activo?: boolean
}

// ----- Sensores -----

// Galpón y dispositivo tal como el backend los anida en cada sensor
// (SENSOR_SELECT sube dos niveles: sensor → galpón → granja).
export interface GalponResumen {
  id: number
  nombre: string
  granja: { id: number; propietario_id: number }
}

// ----- Mediciones -----

