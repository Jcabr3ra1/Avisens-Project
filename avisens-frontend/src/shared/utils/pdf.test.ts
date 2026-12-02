import { describe, expect, it } from 'vitest'
import { crearPdfReporte } from './pdf'

const decodificar = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes)

describe('pdf', () => {
  it('genera un documento PDF 1.4 válido con cabecera, xref y EOF', () => {
    const bytes = crearPdfReporte({
      titulo: 'AVISENS · INFORME DE DESEMPEÑO',
      subtitulo: 'Granja El Bosque · Galpón 1',
      codigoBadge: 'LOT-001',
      metaLineas: ['Ingreso: 2026-11-01', 'Estado: ACTIVO'],
      kpis: {
        titulo: '1. Indicadores Zootécnicos',
        tarjetas: [
          { etiqueta: 'Aves vivas', valor: '980' },
          { etiqueta: 'Peso promedio', valor: '1,85 kg' },
        ],
      },
      tabla: {
        titulo: '2. Historial',
        columnas: [
          { titulo: 'Día', ancho: 1, alineacion: 'left' },
          { titulo: 'Peso (g)', ancho: 1, alineacion: 'right' },
        ],
        filas: [
          ['Día 1', '45 g'],
          ['Día 7', '180 g'],
        ],
      },
    })

    const texto = decodificar(bytes)
    expect(texto.startsWith('%PDF-1.4')).toBe(true)
    expect(texto).toContain('/Type /Catalog')
    expect(texto).toContain('/Encoding /WinAnsiEncoding')
    expect(texto).toContain('xref')
    expect(texto.trimEnd().endsWith('%%EOF')).toBe(true)
    expect(texto).toContain('startxref')
  })

  it('pagina automáticamente tablas largas en múltiples páginas', () => {
    const filas = Array.from({ length: 65 }, (_, i) => [`Día ${i + 1}`, `${(i + 1) * 40} g`])
    const bytes = crearPdfReporte({
      titulo: 'REPORTE EXTENSO',
      subtitulo: 'Prueba de paginación',
      metaLineas: [],
      tabla: {
        titulo: 'Historial completo',
        columnas: [
          { titulo: 'Día', ancho: 1 },
          { titulo: 'Peso', ancho: 1, alineacion: 'right' },
        ],
        filas,
      },
    })

    const texto = decodificar(bytes)
    expect(texto).toContain('/Count 2')
  })
})
