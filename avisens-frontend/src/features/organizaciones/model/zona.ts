import { validarCodigo, validarNombreEntidad, validarTextoSeguro } from '@shared/utils/validacion'
import type { ActualizarZonaPayload, CrearZonaPayload } from '@features/galpones/api/zonas'

export interface FormularioZona {
  nombre: string
  codigo: string
  tipo: string
  xInicio: string
  yInicio: string
  xFin: string
  yFin: string
  color: string
}

export function prepararZona(form: FormularioZona, galpon: { id: number; ancho_metros: number | null; largo_metros: number | null }): { payload?: CrearZonaPayload; error: string } {
  const error = validarNombreEntidad(form.nombre, 'El nombre de la zona', { max: 100 })
    || validarCodigo(form.codigo, 'El código', { requerido: false, max: 40 })
    || validarTextoSeguro(form.tipo, 'El tipo', { max: 40 })
  if (error) return { error }
  if (form.color && !/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(form.color)) return { error: 'El color no es válido.' }
  const valores = [form.xInicio, form.yInicio, form.xFin, form.yFin]
  const conCoordenadas = valores.some((valor) => valor !== '')
  const [xi, yi, xf, yf] = valores.map(Number)
  if (conCoordenadas && (valores.some((valor) => valor === '' || !Number.isFinite(Number(valor))) || xi < 0 || yi < 0 || xf <= xi || yf <= yi || xf > Math.min(galpon.ancho_metros ?? 1000, 1000) || yf > Math.min(galpon.largo_metros ?? 1000, 1000))) {
    return { error: 'Completa las cuatro coordenadas: inicio menor que fin y dentro de las dimensiones del galpón (máximo 1.000 m).' }
  }
  return { error: '', payload: {
    galpon_id: galpon.id,
    nombre: form.nombre.trim(),
    ...(form.codigo.trim() ? { codigo: form.codigo.trim() } : {}),
    ...(form.tipo.trim() ? { tipo_zona: form.tipo.trim() } : {}),
    ...(form.color ? { color_visualizacion: form.color } : {}),
    ...(conCoordenadas ? { coordenada_x_inicio: xi, coordenada_y_inicio: yi, coordenada_x_fin: xf, coordenada_y_fin: yf } : {}),
  } }
}
export function payloadEdicionZona(payload: CrearZonaPayload): ActualizarZonaPayload {
  return { codigo: null, tipo_zona: null, coordenada_x_inicio: null, coordenada_y_inicio: null, coordenada_x_fin: null, coordenada_y_fin: null, color_visualizacion: null, ...payload }
}
