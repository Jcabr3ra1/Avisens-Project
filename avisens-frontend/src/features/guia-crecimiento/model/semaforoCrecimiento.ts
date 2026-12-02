import type { AnomaliaLote, CurvaCrecimiento } from '@features/predicciones/api/predicciones'
import { MARGEN_EN_CURVA_PCT } from './proyeccion'
import { lecturaDelDia } from './reglaCiclo'

export type EstadoSemaforoCrecimiento =
  | 'critico'
  | 'atencion'
  | 'en_previsto'
  | 'encima'
  | 'sin_datos'

export type FuenteSemaforo = 'real' | 'proyectado' | 'real_sin_referencia' | 'sin_datos'

export type SemaforoCrecimientoDia = {
  dia: number
  esHoy: boolean
  estado: EstadoSemaforoCrecimiento
  titulo: string
  detalle: string
  desvioPct: number | null
  fuente: FuenteSemaforo
  pesoDiaG: number | null
  pesoEstandarG: number | null
}

export const UMBRAL_CRITICO_BAJO_PCT = 15

const unDecimal = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export function evaluarSemaforoDia(
  curva: CurvaCrecimiento | null,
  dia: number,
  alertasDelDia: AnomaliaLote[] = [],
): SemaforoCrecimientoDia {
  const lectura = lecturaDelDia(curva, dia)
  const esHoy = curva !== null ? dia === curva.dia_actual : false
  const suficiente = (curva?.modelo.puntos_usados ?? 0) >= 3

  let fuente: FuenteSemaforo = 'sin_datos'
  let desvioPct: number | null = null
  let pesoDiaG: number | null = null
  const pesoEstandarG = lectura?.estandar ?? null

  if (lectura?.real !== null && lectura?.real !== undefined) {
    pesoDiaG = lectura.real
    if (lectura.estandar !== null && lectura.estandar > 0) {
      fuente = 'real'
      desvioPct = ((lectura.real - lectura.estandar) / lectura.estandar) * 100
    } else {
      fuente = 'real_sin_referencia'
    }
  } else if (lectura && suficiente) {
    pesoDiaG = lectura.proyectado
    if (lectura.estandar !== null && lectura.estandar > 0) {
      fuente = 'proyectado'
      desvioPct = ((lectura.proyectado - lectura.estandar) / lectura.estandar) * 100
    }
  }

  const etiquetaFuente = fuente === 'real' ? 'pesaje real' : 'proyección'

  if (desvioPct !== null) {
    const magnitud = unDecimal.format(Math.abs(desvioPct))
    if (desvioPct > MARGEN_EN_CURVA_PCT) {
      return {
        dia,
        esHoy,
        estado: 'encima',
        titulo: 'Por encima de lo previsto',
        detalle: `+${magnitud} % sobre la curva (${etiquetaFuente})`,
        desvioPct,
        fuente,
        pesoDiaG,
        pesoEstandarG,
      }
    }
    if (desvioPct >= -MARGEN_EN_CURVA_PCT) {
      const signo = desvioPct >= 0 ? '+' : '−'
      return {
        dia,
        esHoy,
        estado: 'en_previsto',
        titulo: 'En lo previsto',
        detalle: `${signo}${magnitud} % frente a la curva (${etiquetaFuente})`,
        desvioPct,
        fuente,
        pesoDiaG,
        pesoEstandarG,
      }
    }
    if (desvioPct > -UMBRAL_CRITICO_BAJO_PCT) {
      return {
        dia,
        esHoy,
        estado: 'atencion',
        titulo: 'Por debajo de lo previsto',
        detalle: `−${magnitud} % bajo la curva (${etiquetaFuente})`,
        desvioPct,
        fuente,
        pesoDiaG,
        pesoEstandarG,
      }
    }
    return {
      dia,
      esHoy,
      estado: 'critico',
      titulo: 'Muy por debajo de lo previsto',
      detalle: `−${magnitud} % bajo la curva (${etiquetaFuente})`,
      desvioPct,
      fuente,
      pesoDiaG,
      pesoEstandarG,
    }
  }

  const tieneAlta = alertasDelDia.some((a) => a.severidad === 'alta')
  const tieneMedia = alertasDelDia.some((a) => a.severidad === 'media')

  if (tieneAlta) {
    return {
      dia,
      esHoy,
      estado: 'critico',
      titulo: 'Alerta urgente',
      detalle: `Se registró una anomalía crítica el día ${dia}`,
      desvioPct: null,
      fuente,
      pesoDiaG,
      pesoEstandarG,
    }
  }

  if (tieneMedia) {
    return {
      dia,
      esHoy,
      estado: 'atencion',
      titulo: 'Requiere atención',
      detalle: `Se registró una alerta el día ${dia}`,
      desvioPct: null,
      fuente,
      pesoDiaG,
      pesoEstandarG,
    }
  }

  return {
    dia,
    esHoy,
    estado: 'sin_datos',
    titulo: fuente === 'real_sin_referencia' ? 'Sin curva estándar' : 'Sin datos suficientes',
    detalle: fuente === 'real_sin_referencia'
      ? 'El lote no tiene curva genética para comparar este día'
      : 'Sin pesaje ni proyección comparable en este día',
    desvioPct: null,
    fuente,
    pesoDiaG,
    pesoEstandarG,
  }
}
