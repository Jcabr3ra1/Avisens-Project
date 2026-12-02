import { fechaDeHoy } from '@shared/utils/fechas'
export type ConsumoDiario = {
  id: number
  lote_id: number
  tipo_alimento_id: number | null
  usuario_id: number
  fecha: string
  alimento_kg: number | null
  agua_litros: number | null
  alerta_agua_baja: boolean
  metodo_registro: string | null
  fecha_registro: string
  lote: { id: number; codigo: string }
  tipo_alimento: { id: number; nombre: string } | null
  // Quién hizo el registro (HU-28, escenario 3). Opcional: respuestas viejas no lo traen.
  usuario?: { id: number; nombre_completo: string } | null
}

export type CrearConsumoDiarioPayload = {
  lote_id: number
  fecha: string
  tipo_alimento_id?: number
  alimento_kg?: number
  agua_litros?: number
  metodo_registro?: string
}

export type FormularioConsumo = {
  lote_id: string
  tipo_alimento_id: string
  fecha: string
  alimento_kg: string
  agua_litros: string
}

export const FORMULARIO_CONSUMO_INICIAL: FormularioConsumo = {
  lote_id: '', tipo_alimento_id: '', fecha: fechaDeHoy(), alimento_kg: '', agua_litros: '',
}

// Límites máximos razonables: dejan amplio margen sobre tablas de producción
// pero previenen valores astronómicos y notación científica absurda (ej. 1e+40).
export const ALIMENTO_MAXIMO_KG = 50_000
export const AGUA_MAXIMO_LITROS = 100_000

export function errorDeConsumo(form: FormularioConsumo): string {
  const tieneAlimento = form.alimento_kg.trim() !== ''
  const tieneAgua = form.agua_litros.trim() !== ''
  if (!tieneAlimento && !tieneAgua) {
    return 'Registra al menos el alimento o el agua consumida.'
  }
  if (tieneAlimento) {
    const alimento = Number(form.alimento_kg)
    if (Number.isNaN(alimento) || alimento <= 0) {
      return 'El alimento consumido debe ser mayor a 0 kg.'
    }
    if (alimento > ALIMENTO_MAXIMO_KG) {
      return `Ingrese una cantidad de alimento razonable (máximo ${ALIMENTO_MAXIMO_KG.toLocaleString('es-CO')} kg).`
    }
    if (!form.tipo_alimento_id) {
      return 'Selecciona el tipo de alimento consumido.'
    }
  }
  if (tieneAgua) {
    const agua = Number(form.agua_litros)
    if (Number.isNaN(agua) || agua <= 0) {
      return 'El agua consumida debe ser mayor a 0 litros.'
    }
    if (agua > AGUA_MAXIMO_LITROS) {
      return `Ingrese una cantidad de agua razonable (máximo ${AGUA_MAXIMO_LITROS.toLocaleString('es-CO')} L).`
    }
  }
  return ''
}

// HU-28, escenario 1: con cada registro se calcula el consumo por ave y la
// relación agua/alimento. Las aves del día son las alojadas menos las muertas
// antes de esa fecha, igual que la gráfica «Consumo diario por ave» de la guía.
export type MuerteRegistrada = { lote_id: number; fecha: string; cantidad_aves: number }

export function avesAlDia(
  loteId: number,
  fecha: string,
  cantidadInicial: number | undefined,
  mortalidad: MuerteRegistrada[],
): number | null {
  if (!cantidadInicial || cantidadInicial <= 0) return null
  const dia = fecha.slice(0, 10)
  const muertas = mortalidad
    .filter((m) => m.lote_id === loteId && m.fecha.slice(0, 10) < dia)
    .reduce((total, m) => total + m.cantidad_aves, 0)
  const vivas = cantidadInicial - muertas
  return vivas > 0 ? vivas : null
}

export type IndicadoresConsumo = {
  alimentoGramosPorAve: number | null
  aguaMililitrosPorAve: number | null
  relacionAguaAlimento: number | null
}

export function indicadoresConsumo(
  consumo: Pick<ConsumoDiario, 'alimento_kg' | 'agua_litros'>,
  aves: number | null,
): IndicadoresConsumo {
  const alimento = consumo.alimento_kg === null ? null : Number(consumo.alimento_kg)
  const agua = consumo.agua_litros === null ? null : Number(consumo.agua_litros)
  const porAve = (valor: number | null) =>
    valor !== null && Number.isFinite(valor) && valor > 0 && aves ? Math.round((valor * 1000) / aves) : null
  const relacion =
    alimento !== null && agua !== null && alimento > 0 && agua > 0
      ? Math.round((agua / alimento) * 100) / 100
      : null
  return {
    alimentoGramosPorAve: porAve(alimento),
    aguaMililitrosPorAve: porAve(agua),
    relacionAguaAlimento: relacion,
  }
}

// En pollo de engorde el ave bebe cerca de 1,6 a 2,2 litros por kilo de
// alimento. Fuera de ese rango conviene revisar bebederos o desperdicio.
export const RELACION_AGUA_ALIMENTO_MINIMA = 1.6
export const RELACION_AGUA_ALIMENTO_MAXIMA = 2.2

export function relacionFueraDeRango(relacion: number | null): boolean {
  return relacion !== null && (relacion < RELACION_AGUA_ALIMENTO_MINIMA || relacion > RELACION_AGUA_ALIMENTO_MAXIMA)
}
