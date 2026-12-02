import { describe, expect, it } from 'vitest'
import { crearLibroXlsx } from '@shared/utils/xlsx'
import { hojaDeProspectos, type ProspectoParaExcel } from './prospectosExcel'

const prospecto: ProspectoParaExcel = {
  id: 17, nombre: '=Ana & <Familia>', granja: 'La Esperanza', telefono: '03001234567',
  municipio: 'Montería', canal: 'web', puntaje: 0, clasificacion: 'frio', estado: 'calificado',
  asesorId: null, fechaInicio: '2026-11-01T05:00:00.000Z', fechaFinalizacion: null,
  ultimaActividad: '2026-11-01T06:00:00.000Z', departamento: 'Córdoba', numeroGalpones: 2,
  areaGalponM2: 450.5, rol: 'Propietario', accionSiguiente: null, fechaCallback: null,
  senalCaliente: false, resultadoCierre: null,
}

describe('Excel de prospectos', () => {
  it('mantiene las columnas del listado y sus tipos, sin truncar las filas', () => {
    const hoja = hojaDeProspectos(Array.from({ length: 205 }, () => prospecto))
    expect(hoja.nombre).toBe('Prospectos')
    expect(hoja.filas).toHaveLength(206)
    expect(hoja.filas[0]).toEqual([
      'ID', 'Nombre', 'Granja', 'Teléfono', 'Municipio', 'Origen', 'Puntaje', 'Clasificación', 'Estado',
      'ID asesor', 'Fecha de inicio (ISO)', 'Fecha de finalización (ISO)', 'Última actividad (ISO)',
      'Departamento', 'Número de galpones', 'Área por galpón (m²)', 'Rol', 'Acción siguiente',
      'Llamada agendada (ISO)', 'Señal de interés alto', 'Resultado de cierre',
    ].map((valor) => ({ valor, estilo: 'titulo' })))
    expect(hoja.filas[1]).toEqual([
      17, '=Ana & <Familia>', 'La Esperanza', '03001234567', 'Montería', 'web', 0, 'frio', 'calificado',
      null, '2026-11-01T05:00:00.000Z', null, '2026-11-01T06:00:00.000Z', 'Córdoba', 2, 450.5,
      'Propietario', null, null, 'No', null,
    ])
  })
  it('genera un XLSX real con ceros numéricos y contactos como texto', () => {
    const libro = crearLibroXlsx([hojaDeProspectos([prospecto])])
    expect(new DataView(libro.buffer).getUint32(0, true)).toBe(0x04034b50)
    const xml = new TextDecoder().decode(libro)
    expect(xml).toContain('xl/worksheets/sheet1.xml')
    expect(xml).toContain('<c r="G2"><v>0</v></c>')
    expect(xml).toContain('<c r="D2" t="inlineStr"><is><t xml:space="preserve">03001234567</t>')
    expect(xml).toContain('=Ana &amp; &lt;Familia&gt;')
    expect(xml).not.toContain('<f>')
  })
  it('conserva los encabezados cuando no hay resultados', () => {
    expect(hojaDeProspectos([]).filas).toHaveLength(1)
  })
})
