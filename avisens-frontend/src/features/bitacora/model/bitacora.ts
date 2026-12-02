import { fechaDeHoy } from '@shared/utils/fechas'
import { validarTextoSeguro } from '@shared/utils/validacion'
export type Pesaje = { id:number; lote_id:number; fecha:string; peso_promedio_g:number; cantidad_aves_pesadas:number|null; peso_objetivo_g:number|null; observaciones:string|null }
export type Mortalidad = { id:number; lote_id:number; fecha:string; cantidad_aves:number; causa_presuntiva:string|null; disposicion:string|null; observaciones:string|null; foto_mime_type?:string|null; usuario?:{ id:number; nombre_completo:string }|null }
export type EventoSanitario = {
  id: number
  lote_id: number
  evento_padre_id?: number | null
  estado?: 'activo' | 'finalizado' | string
  fecha_cierre?: string | null
  observaciones_cierre?: string | null
  cantidad_insumo?: number | string | null
  movimiento_inventario_id?: number | null
  fecha: string
  tipo: string
  producto: string | null
  diagnostico: string | null
  cantidad_aves: number | null
  observaciones: string | null
  insumo_id?: number | null
  dosis?: string | null
  via_aplicacion?: string | null
  insumo?: { id: number; nombre: string; unidad_medida?: string } | null
  caso_padre?: { id: number; tipo: string; diagnostico: string | null; estado: string } | null
  _count?: { seguimientos: number }
}
export type TipoRegistro = 'peso' | 'mortalidad' | 'sanitario'
export type FormularioRegistro = {
  fecha: string
  peso_promedio_g: string
  cantidad_aves_pesadas: string
  peso_objetivo_g: string
  cantidad_aves: string
  causa_presuntiva: string
  tipo: string
  producto: string
  diagnostico: string
  observaciones: string
  dosis: string
  via_aplicacion: string
  insumo_id: string
  cantidad_insumo: string
  evento_padre_id: string
}
export const FORMULARIO_INICIAL: FormularioRegistro = {
  fecha: fechaDeHoy(),
  peso_promedio_g: '',
  cantidad_aves_pesadas: '',
  peso_objetivo_g: '',
  cantidad_aves: '',
  causa_presuntiva: '',
  tipo: 'vacunacion',
  producto: '',
  diagnostico: '',
  observaciones: '',
  dosis: '',
  via_aplicacion: '',
  insumo_id: '',
  cantidad_insumo: '',
  evento_padre_id: '',
}

// Vías de aplicación de un tratamiento. El backend guarda texto libre; estas
// son las de su documentación (ocular, oral, agua, subcutánea, intramuscular)
// más las que ofrece la app Android.
export const VIAS_APLICACION = [
  ['ocular', 'Ocular'],
  ['nasal', 'Nasal'],
  ['oral', 'Oral'],
  ['agua', 'En el agua de bebida'],
  ['alimento', 'En el alimento'],
  ['subcutanea', 'Subcutánea'],
  ['intramuscular', 'Intramuscular'],
  ['otra', 'Otra'],
] as const

// HU-27, escenario 1: la causa presuntiva se elige de una lista. Es la misma
// de la app Android (MainActivity.CausasMortalidad) para que los reportes por
// causa sumen igual en las dos plataformas; «Otra causa» deja escribirla.
export const CAUSAS_MORTALIDAD = [
  'Golpe de calor',
  'Estrés por frío',
  'Enfermedad respiratoria',
  'Enfermedad digestiva',
  'Deshidratación',
  'Aplastamiento',
  'Lesiones físicas',
  'Problemas de alimentación',
  'Causa desconocida',
] as const
export const OTRA_CAUSA = 'Otra causa'

// Qué opción de la lista corresponde a una causa guardada: la misma si está en
// la lista, «Otra causa» si es un texto propio y vacío si no se indicó.
export function opcionDeCausa(causa: string): string {
  const limpia = causa.trim()
  if (!limpia) return ''
  return (CAUSAS_MORTALIDAD as readonly string[]).includes(limpia) ? limpia : OTRA_CAUSA
}

// HU-57, escenario 2: en cada seguimiento de un caso sanitario el operario
// indica en qué estado están las aves afectadas. Se guarda en «diagnostico»
// del seguimiento, que el backend ya conserva por cada evento hijo.
export const ESTADOS_SEGUIMIENTO = [
  'En tratamiento',
  'En recuperación',
  'Recuperadas',
  'Sin mejoría',
] as const

export type PasoEvolucion = {
  id: number
  fecha: string
  etiqueta: string
  aves: number | null
  estado: string
  observaciones: string
}

// Línea de tiempo del caso: el registro inicial y sus seguimientos, del más
// antiguo al más reciente, para ver cómo evolucionaron las aves.
export function evolucionDelCaso(caso: EventoSanitario, seguimientos: EventoSanitario[]): PasoEvolucion[] {
  const pasos = [...seguimientos]
    .sort((a, b) => a.fecha.slice(0, 10).localeCompare(b.fecha.slice(0, 10)) || a.id - b.id)
    .map((seguimiento, indice) => ({
      id: seguimiento.id,
      fecha: seguimiento.fecha,
      etiqueta: `Seguimiento ${indice + 1}`,
      aves: seguimiento.cantidad_aves,
      estado: seguimiento.diagnostico || 'Sin estado indicado',
      observaciones: seguimiento.observaciones || '',
    }))
  return [
    {
      id: caso.id,
      fecha: caso.fecha,
      etiqueta: 'Caso abierto',
      aves: caso.cantidad_aves,
      estado: caso.diagnostico || caso.producto || 'Sin diagnóstico',
      observaciones: caso.observaciones || '',
    },
    ...pasos,
  ]
}

// Alineado con el límite del backend (PESO_MAXIMO_POLLO_G = 10.000 g).
export const PESO_MINIMO_G = 1
export const PESO_MAXIMO_G = 10_000
export const AVES_MAXIMO = 100_000

// Un producto o un diagnóstico siempre tiene letras («Newcastle», «Enrofloxacina 10 %»).
export const TIENE_LETRAS = /\p{L}/u

export function errorDeRegistro(tipo: TipoRegistro, form: FormularioRegistro): string {
  if (!form.fecha) return 'Selecciona la fecha del registro.'
  const errorObs = validarTextoSeguro(form.observaciones, 'Las observaciones', {
    max: 500,
    multilinea: true,
  })
  if (errorObs) return errorObs
  if (tipo === 'peso') {
    const peso = Number(form.peso_promedio_g)
    if (!form.peso_promedio_g || Number.isNaN(peso)) return 'Escribe el peso promedio en gramos.'
    if (peso < PESO_MINIMO_G) return `El peso promedio debe ser al menos de ${PESO_MINIMO_G} g.`
    if (peso > PESO_MAXIMO_G) {
      return `Ingrese un peso promedio razonable (máximo ${PESO_MAXIMO_G.toLocaleString('es-CO')} g).`
    }
    if (form.peso_objetivo_g) {
      const objetivo = Number(form.peso_objetivo_g)
      if (Number.isNaN(objetivo) || objetivo < PESO_MINIMO_G) {
        return `El peso objetivo debe ser al menos de ${PESO_MINIMO_G} g.`
      }
      if (objetivo > PESO_MAXIMO_G) {
        return `Ingrese un peso objetivo razonable (máximo ${PESO_MAXIMO_G.toLocaleString('es-CO')} g).`
      }
    }
    if (form.cantidad_aves_pesadas) {
      const cant = Number(form.cantidad_aves_pesadas)
      if (!Number.isInteger(cant) || cant < 1) return 'La cantidad de aves pesadas debe ser un entero de al menos 1.'
      if (cant > AVES_MAXIMO) {
        return `La cantidad de aves pesadas no puede superar ${AVES_MAXIMO.toLocaleString('es-CO')}.`
      }
    }
  }
  if (tipo === 'mortalidad') {
    const cant = Number(form.cantidad_aves)
    if (!form.cantidad_aves || !Number.isInteger(cant) || cant < 1) return 'La cantidad de aves fallecidas debe ser un entero de al menos 1.'
    if (cant > AVES_MAXIMO) {
      return `La cantidad de aves fallecidas no puede superar ${AVES_MAXIMO.toLocaleString('es-CO')}.`
    }
    const errorCausa = validarTextoSeguro(form.causa_presuntiva, 'La causa probable', {
      max: 150,
      exigirLetras: true,
    })
    if (errorCausa) return errorCausa
  }
  if (tipo === 'sanitario') {
    if (form.evento_padre_id) {
      if (!form.cantidad_aves) return 'Indica cuántas aves siguen afectadas en este seguimiento.'
      if (!form.diagnostico.trim()) return 'Indica el estado de las aves en este seguimiento.'
    }
    if (form.producto.trim() && !TIENE_LETRAS.test(form.producto)) {
      return 'Escribe el nombre del producto o vacuna, no solo números.'
    }
    const errorProducto = validarTextoSeguro(form.producto, 'El producto o vacuna', { max: 150 })
    if (errorProducto) return errorProducto
    if (form.diagnostico.trim() && !TIENE_LETRAS.test(form.diagnostico)) {
      return 'Escribe el diagnóstico con palabras, no solo números.'
    }
    const errorDiagnostico = validarTextoSeguro(form.diagnostico, 'El diagnóstico', { max: 150 })
    if (errorDiagnostico) return errorDiagnostico
    const errorDosis = validarTextoSeguro(form.dosis, 'La dosis', { max: 80 })
    if (errorDosis) return errorDosis
    if (form.cantidad_aves) {
      const cant = Number(form.cantidad_aves)
      if (!Number.isInteger(cant) || cant < 1) return 'Las aves tratadas deben ser un número entero de al menos 1.'
      if (cant > AVES_MAXIMO) {
        return `Las aves tratadas no pueden superar ${AVES_MAXIMO.toLocaleString('es-CO')}.`
      }
    }
    if (form.cantidad_insumo) {
      if (!form.insumo_id) return 'Selecciona primero el insumo de bodega a descontar.'
      const cantInsumo = Number(form.cantidad_insumo)
      if (!Number.isFinite(cantInsumo) || cantInsumo <= 0 || cantInsumo > 10_000_000) {
        return 'La cantidad de insumo a descontar debe ser mayor que 0 y menor a 10.000.000.'
      }
    }
  }
  return ''
}

const texto = (valor: number | string | null | undefined) => (valor === null || valor === undefined ? '' : String(valor))

export function formularioDesde(tipo: TipoRegistro, registro: Pesaje | Mortalidad | EventoSanitario): FormularioRegistro {
  const base = { ...FORMULARIO_INICIAL, fecha: registro.fecha.slice(0, 10), observaciones: texto(registro.observaciones) }
  if (tipo === 'peso') {
    const pesaje = registro as Pesaje
    return {
      ...base,
      peso_promedio_g: texto(pesaje.peso_promedio_g),
      cantidad_aves_pesadas: texto(pesaje.cantidad_aves_pesadas),
      peso_objetivo_g: texto(pesaje.peso_objetivo_g),
    }
  }
  if (tipo === 'mortalidad') {
    const muerte = registro as Mortalidad
    return { ...base, cantidad_aves: texto(muerte.cantidad_aves), causa_presuntiva: texto(muerte.causa_presuntiva) }
  }
  const evento = registro as EventoSanitario
  return {
    ...base,
    tipo: evento.tipo,
    producto: texto(evento.producto),
    diagnostico: texto(evento.diagnostico),
    cantidad_aves: texto(evento.cantidad_aves),
    dosis: texto(evento.dosis),
    via_aplicacion: texto(evento.via_aplicacion),
    insumo_id: texto(evento.insumo_id),
    cantidad_insumo: texto(evento.cantidad_insumo),
    evento_padre_id: texto(evento.evento_padre_id),
  }
}

export function payloadRegistro(
  tipo: TipoRegistro,
  form: FormularioRegistro,
  loteId: number,
  editando = false,
): object {
  const base = {
    lote_id: loteId,
    fecha: form.fecha,
    metodo_registro: 'manual',
    observaciones: form.observaciones || undefined,
  }
  if (tipo === 'peso') {
    return {
      ...base,
      peso_promedio_g: Number(form.peso_promedio_g),
      cantidad_aves_pesadas: form.cantidad_aves_pesadas ? Number(form.cantidad_aves_pesadas) : undefined,
      peso_objetivo_g: form.peso_objetivo_g ? Number(form.peso_objetivo_g) : undefined,
    }
  }
  if (tipo === 'mortalidad') {
    return { ...base, cantidad_aves: Number(form.cantidad_aves), causa_presuntiva: form.causa_presuntiva || undefined }
  }
  const sanitario: Record<string, unknown> = {
    ...base,
    tipo: form.tipo,
    producto: form.producto || undefined,
    diagnostico: form.diagnostico || undefined,
    cantidad_aves: form.cantidad_aves ? Number(form.cantidad_aves) : undefined,
    dosis: form.dosis.trim() || undefined,
    via_aplicacion: form.via_aplicacion || undefined,
    insumo_id: form.insumo_id ? Number(form.insumo_id) : undefined,
  }
  if (!editando) {
    if (form.evento_padre_id) sanitario.evento_padre_id = Number(form.evento_padre_id)
    if (form.insumo_id && form.cantidad_insumo) sanitario.cantidad_insumo = Number(form.cantidad_insumo)
  }
  return sanitario
}
