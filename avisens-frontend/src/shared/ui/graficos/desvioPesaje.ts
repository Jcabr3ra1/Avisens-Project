import { calcularDesvioPct } from '@features/guia-crecimiento/model/guiaCrecimiento'
import { TOLERANCIA_PESO_PCT } from '@features/bitacora/model/resumenBitacora'

type PuntoConReferencia = { real_g: number | null; estandar_g: number | null; marca_g: number | null }

// HU-26, escenario 2: el pesaje que se aleja más de ±7 % de la curva de
// referencia (estándar genético o, si no hay, la de la marca) va en rojo.
export function desvioDelPesaje(punto: PuntoConReferencia): number | null {
  const desvio = calcularDesvioPct(punto.real_g, punto.estandar_g ?? punto.marca_g)
  return desvio === null ? null : Math.round(desvio * 10) / 10
}

export function pesajeFueraDeCurva(punto: PuntoConReferencia): boolean {
  const desvio = desvioDelPesaje(punto)
  return desvio !== null && Math.abs(desvio) > TOLERANCIA_PESO_PCT
}
