import {
  PATRON_CEDULA,
  validarNombreEntidad,
  validarNombrePersona,
  validarNit,
  validarTelefonoPublico,
} from '@shared/utils/validacion'
import type { ConvertirProspectoPayload } from '../api/prospectos'
import type { ProspectoDetalle } from '../api/prospectos'

export interface FormularioConversion {
  nombre_completo: string
  cedula: string
  email: string
  telefono: string
  organizacion_nombre: string
  organizacion_nit: string
  organizacion_plan: string
  granja_nombre: string
  granja_municipio: string
}

// Se reutilizan los datos que el prospecto ya entregó; los que el chatbot no
// pide se dejan para que el asesor los confirme durante la llamada.
export function prellenarDesde(prospecto: ProspectoDetalle): FormularioConversion {
  return {
    nombre_completo: prospecto.nombre ?? '',
    cedula: prospecto.documento ?? '',
    email: prospecto.email ?? '',
    telefono: prospecto.telefono ?? '',
    organizacion_nombre: prospecto.nombre_granja?.trim() || nombreDeOrganizacion(prospecto.nombre),
    organizacion_nit: '',
    organizacion_plan: '',
    // La granja y el municipio ya no los recoge el chatbot: no se inventan al
    // convertir, porque el asesor debe confirmar el dato real.
    granja_nombre: '',
    granja_municipio: '',
  }
}

// Replica el nombre que generará el backend cuando no se proporciona una
// organización, para que el asesor pueda revisarlo antes de crearla.
export function nombreDeOrganizacion(nombre: string | null): string {
  const limpio = nombre?.trim()
  return limpio ? `Organización de ${limpio}` : ''
}

function cedulaLimpia(valor: string): string {
  return valor.replace(/[\s.-]/g, '')
}

export function errorDeConversion(form: FormularioConversion): string {
  if (!form.nombre_completo.trim()) return 'El nombre del propietario es obligatorio.'
  const errorNombre = validarNombrePersona(form.nombre_completo, 'El nombre del propietario', 120)
  if (errorNombre) return errorNombre
  if (!form.cedula.trim()) return 'La cédula es obligatoria: pídesela al cliente.'
  if (!PATRON_CEDULA.test(cedulaLimpia(form.cedula))) {
    return 'La cédula debe tener entre 6 y 10 dígitos numéricos.'
  }
  if (!form.granja_nombre.trim()) return 'El nombre de la granja es obligatorio: sin ella el cliente entra a un sistema vacío.'
  if (form.granja_nombre.trim().length < 2) return 'El nombre de la granja es demasiado corto.'
  const errorGranja = validarNombreEntidad(form.granja_nombre, 'El nombre de la granja', { max: 120 })
  if (errorGranja) return errorGranja
  const errorOrg = validarNombreEntidad(form.organizacion_nombre, 'La organización', { requerido: false, max: 150 })
  if (errorOrg) return errorOrg
  const errorNit = validarNit(form.organizacion_nit, true)
  if (errorNit) return errorNit
  if (!PLANES_ORGANIZACION.some((plan) => plan.valor === form.organizacion_plan)) return 'Selecciona un plan válido para la organización.'
  const errorMunicipio = validarNombreEntidad(form.granja_municipio, 'El municipio', { requerido: false, max: 100 })
  if (errorMunicipio) return errorMunicipio
  const errorTel = validarTelefonoPublico(form.telefono)
  if (errorTel) return errorTel
  if (form.email.trim() && !correoValido(form.email)) return 'Ese correo no parece válido.'
  return ''
}

export function primerCampoInvalido(
  form: FormularioConversion,
): keyof FormularioConversion | null {
  if (!form.nombre_completo.trim() || validarNombrePersona(form.nombre_completo, 'El nombre del propietario', 120)) {
    return 'nombre_completo'
  }
  if (!form.cedula.trim() || !PATRON_CEDULA.test(cedulaLimpia(form.cedula))) return 'cedula'
  if (
    !form.granja_nombre.trim() ||
    form.granja_nombre.trim().length < 2 ||
    validarNombreEntidad(form.granja_nombre, 'El nombre de la granja', { max: 120 })
  ) {
    return 'granja_nombre'
  }
  if (validarNombreEntidad(form.organizacion_nombre, 'La organización', { requerido: false, max: 150 })) {
    return 'organizacion_nombre'
  }
  if (validarNit(form.organizacion_nit, true)) return 'organizacion_nit'
  if (!PLANES_ORGANIZACION.some((plan) => plan.valor === form.organizacion_plan)) return 'organizacion_plan'
  if (validarNombreEntidad(form.granja_municipio, 'El municipio', { requerido: false, max: 100 })) {
    return 'granja_municipio'
  }
  if (validarTelefonoPublico(form.telefono)) return 'telefono'
  if (form.email.trim() && !correoValido(form.email)) return 'email'
  return null
}

function correoValido(correo: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo.trim())
}

export const PLANES_ORGANIZACION = [
  { valor: 'free', etiqueta: 'Free' },
  { valor: 'basic', etiqueta: 'Basic' },
  { valor: 'pro', etiqueta: 'Pro' },
  { valor: 'enterprise', etiqueta: 'Enterprise' },
] as const

// La conversión siempre crea un Propietario. El formulario no expone ni envía
// un rol para evitar crear por accidente una cuenta administrativa.
export function payloadDeConversion(
  form: FormularioConversion,
): ConvertirProspectoPayload {
  const payload: ConvertirProspectoPayload = {
    nombre_completo: form.nombre_completo.trim(),
    cedula: form.cedula.trim(),
    email: form.email.trim().toLowerCase() || null,
    granja_nombre: form.granja_nombre.trim(),
    organizacion_nit: form.organizacion_nit.trim().replace(/[.\s]/g, ''),
    organizacion_plan: form.organizacion_plan,
  }
  if (form.telefono.trim()) payload.telefono = form.telefono.trim()
  if (form.organizacion_nombre.trim()) {
    payload.organizacion_nombre = form.organizacion_nombre.trim()
  }
  if (form.granja_municipio.trim()) {
    payload.granja_municipio = form.granja_municipio.trim()
  }
  return payload
}

const CAMPOS: readonly string[] = [
  'nombre_completo',
  'cedula',
  'email',
  'telefono',
  'organizacion_nombre',
  'organizacion_nit',
  'organizacion_plan',
  'granja_nombre',
  'granja_municipio',
]

// El backend puede responder un 409 por duplicado o un 400 de class-validator.
// Ambos formatos se traducen al campo que el asesor debe corregir.
export function campoSenalado(mensaje: string): keyof FormularioConversion | null {
  const duplicado = /ese valor en:\s*([a-z_]+)/i.exec(mensaje)
  if (duplicado) {
    const campo = duplicado[1].toLowerCase()
    if (campo === 'cedula') return 'cedula'
    if (campo === 'email' || campo === 'correo') return 'email'
    if (campo === 'nit' || campo === 'organizacion_nit') return 'organizacion_nit'
    return null
  }

  for (const tramo of mensaje.split(',')) {
    const nombrado = /^\s*([a-z_]+)\s+(?:must|should|has|is)\b/i.exec(tramo)
    if (nombrado && CAMPOS.includes(nombrado[1].toLowerCase())) {
      return nombrado[1].toLowerCase() as keyof FormularioConversion
    }
  }
  return null
}
