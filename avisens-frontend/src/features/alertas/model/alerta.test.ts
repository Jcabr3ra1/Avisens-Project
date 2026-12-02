import { describe, expect, it } from 'vitest'
import type { Alerta } from '../api/alertas'
import {
  conUnidad,
  desviacionAlerta,
  esCriticidadAlta,
  etiquetaCriticidad,
  etiquetaTipoAlerta,
  filtrarAlertas,
  normalizarCriticidad,
  obtenerResumenAlertas,
  requiereConfirmarLectura,
  textoDesviacion,
} from './alerta'

function alerta(criticidad: string, estado = 'abierta'): Alerta {
  return { criticidad, estado } as Alerta
}

describe('esCriticidadAlta', () => {
  it('reconoce los dos niveles graves que emite el backend', () => {
    expect(esCriticidadAlta('alta')).toBe(true)
    expect(esCriticidadAlta('critica')).toBe(true)
  })

  it('acepta la variante con tilde', () => {
    // El campo viaja como texto libre y han aparecido las dos formas.
    expect(esCriticidadAlta('crítica')).toBe(true)
  })

  it('no se deja engañar por mayúsculas', () => {
    expect(esCriticidadAlta('CRÍTICA')).toBe(true)
    expect(esCriticidadAlta('Alta')).toBe(true)
  })

  it('los niveles leves no son graves', () => {
    expect(esCriticidadAlta('media')).toBe(false)
    expect(esCriticidadAlta('baja')).toBe(false)
  })
})

describe('etiquetaCriticidad', () => {
  it('critica ya no se muestra como Informativa', () => {
    // Este era el bug: 'critica' es el nivel MÁS grave del backend y caía al
    // último return, así que se pintaba como el más leve.
    expect(etiquetaCriticidad('critica')).toBe('Crítica')
    expect(etiquetaCriticidad('crítica')).toBe('Crítica')
  })

  it('mantiene las etiquetas que ya existían', () => {
    expect(etiquetaCriticidad('alta')).toBe('Crítica')
    expect(etiquetaCriticidad('media')).toBe('Atención')
    expect(etiquetaCriticidad('baja')).toBe('Informativa')
  })
})

describe('obtenerResumenAlertas', () => {
  it('cuenta como crítica una alerta marcada critica', () => {
    const resumen = obtenerResumenAlertas([alerta('critica'), alerta('media')])
    expect(resumen.criticas).toBe(1)
  })

  it('una crítica ya cerrada no sigue contando', () => {
    const resumen = obtenerResumenAlertas([alerta('critica', 'cerrada')])
    expect(resumen.criticas).toBe(0)
  })

  it('una crítica en atención sigue siendo crítica', () => {
    const resumen = obtenerResumenAlertas([alerta('alta', 'en_proceso')])
    expect(resumen.criticas).toBe(1)
  })

  it('separa por atender de en atención', () => {
    const resumen = obtenerResumenAlertas([
      alerta('media', 'abierta'),
      alerta('media', 'en_proceso'),
      alerta('media', 'cerrada'),
    ])
    expect(resumen).toMatchObject({ total: 3, abiertas: 1, enProceso: 1 })
  })
})

describe('filtrarAlertas', () => {
  const filtros = { estado: 'todas', criticidad: 'todas', galponId: 'todos' } as const

  it('filtrar por Crítica también trae las marcadas critica', () => {
    // El desplegable manda 'alta'; sin esto, las más graves quedaban fuera.
    const visibles = filtrarAlertas(
      [alerta('alta'), alerta('critica'), alerta('media')],
      { ...filtros, criticidad: 'alta' },
    )
    expect(visibles).toHaveLength(2)
  })

  it('filtrar por Atención no arrastra las graves', () => {
    const visibles = filtrarAlertas(
      [alerta('alta'), alerta('critica'), alerta('media')],
      { ...filtros, criticidad: 'media' },
    )
    expect(visibles).toHaveLength(1)
  })

  it('sin filtro se ven todas', () => {
    const visibles = filtrarAlertas([alerta('alta'), alerta('media')], filtros)
    expect(visibles).toHaveLength(2)
  })

  it('filtrar por activas excluye alertas cerradas', () => {
    const visibles = filtrarAlertas(
      [alerta('alta', 'abierta'), alerta('alta', 'en_proceso'), alerta('alta', 'cerrada')],
      { ...filtros, estado: 'activas', criticidad: 'alta' },
    )
    expect(visibles).toHaveLength(2)
  })
})

describe('normalizarCriticidad', () => {
  it('deja los niveles leves comparables entre sí', () => {
    expect(normalizarCriticidad('Media')).toBe('media')
    expect(normalizarCriticidad(' BAJA ')).toBe('baja')
  })
})

describe('filtrar por los niveles leves', () => {
  it('filtrar por Atención encuentra la escrita en mayúsculas', () => {
    // El filtro comparaba contra la cadena cruda: un 'Media' del backend
    // desaparecía del desplegable sin que nada avisara.
    const alertas = [alerta('Media'), alerta('baja')]
    const filtradas = filtrarAlertas(alertas, {
      estado: 'todas',
      criticidad: 'media',
      galponId: 'todos',
    })
    expect(filtradas).toHaveLength(1)
  })
})

describe('etiquetaCriticidad con mayúsculas', () => {
  it('Media sigue siendo Atención', () => {
    expect(etiquetaCriticidad('Media')).toBe('Atención')
  })
})

describe('detalle de la alerta (HU-22, escenario 1)', () => {
  it('calcula la desviación respecto al límite que cruzó', () => {
    expect(desviacionAlerta({ valor_detectado: 27, valor_umbral: 24 })).toBe(12.5)
    expect(desviacionAlerta({ valor_detectado: 45, valor_umbral: 50 })).toBe(-10)
  })

  it('sin lectura o sin límite no inventa una desviación', () => {
    expect(desviacionAlerta({ valor_detectado: null, valor_umbral: 24 })).toBeNull()
    expect(desviacionAlerta({ valor_detectado: 27, valor_umbral: null })).toBeNull()
    expect(desviacionAlerta({ valor_detectado: 27, valor_umbral: 0 })).toBeNull()
  })

  it('muestra la desviación con signo', () => {
    expect(textoDesviacion(12.5)).toBe('+12,5 %')
    expect(textoDesviacion(-10)).toBe('-10 %')
    expect(textoDesviacion(null)).toBe('—')
  })

  it('nombra la variable de las alertas del motor de producción', () => {
    expect(etiquetaTipoAlerta('mortalidad')).toBe('Mortalidad')
    expect(etiquetaTipoAlerta('agua_baja')).toBe('Consumo de agua')
    expect(etiquetaTipoAlerta('Temperatura')).toBe('Temperatura')
  })

  it('pone la unidad de cada variable', () => {
    expect(conUnidad(26.4, 'Temperatura')).toBe('26,4 °C')
    expect(conUnidad(74, 'Humedad')).toBe('74 %')
    expect(conUnidad(60, 'agua_baja')).toBe('60 L')
    expect(conUnidad(null, 'Temperatura')).toBe('—')
  })
})

describe('confirmación de lectura (HU-22, escenario 2)', () => {
  it('el operario confirma la lectura de una alerta por atender antes de cerrarla', () => {
    expect(requiereConfirmarLectura('abierta', true)).toBe(true)
  })

  it('una alerta ya tomada no pide confirmar otra vez', () => {
    expect(requiereConfirmarLectura('en_proceso', true)).toBe(false)
  })

  it('no aplica a los demás roles', () => {
    expect(requiereConfirmarLectura('abierta', false)).toBe(false)
  })
})
