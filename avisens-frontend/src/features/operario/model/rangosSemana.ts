import { umbralDeLaSemana } from '@features/monitoreo/model/umbralSemana'

// HU-52, escenario 1: el inicio muestra las entradas configuradas para la
// semana de vida vigente del lote (rango aceptable de cada variable). Se usa
// la misma regla que el motor de alertas: el umbral de esa semana o, si no
// hay, el de la última semana configurada antes de ella.

export type UmbralRango = {
  galpon_id: number
  variable: string
  semana_vida: number
  vigente: boolean
  valor_minimo: number
  valor_maximo: number
  unidad: string
}

export type RangoSemana = {
  variable: string
  etiqueta: string
  minimo: number
  maximo: number
  unidad: string
}

const VARIABLES: Array<[string, string]> = [
  ['temperatura', 'Temperatura'],
  ['humedad', 'Humedad'],
  ['luminosidad', 'Luminosidad'],
]

export function rangosDeLaSemana(umbrales: UmbralRango[], galponId: number, semanaVida: number): RangoSemana[] {
  return VARIABLES.flatMap(([variable, etiqueta]) => {
    const umbral = umbralDeLaSemana(umbrales, galponId, variable, semanaVida)
    return umbral
      ? [{ variable, etiqueta, minimo: umbral.valor_minimo, maximo: umbral.valor_maximo, unidad: umbral.unidad }]
      : []
  })
}
