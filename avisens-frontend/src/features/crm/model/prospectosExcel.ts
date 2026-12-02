import type { HojaXlsx } from '@shared/utils/xlsx'
import type { ProspectoVista } from './prospectoVista'

const COLUMNAS = [
  ['id', 'ID'],
  ['nombre', 'Nombre'],
  ['granja', 'Granja'],
  ['telefono', 'Teléfono'],
  ['municipio', 'Municipio'],
  ['canal', 'Origen'],
  ['puntaje', 'Puntaje'],
  ['clasificacion', 'Clasificación'],
  ['estado', 'Estado'],
  ['asesorId', 'ID asesor'],
  ['fechaInicio', 'Fecha de inicio (ISO)'],
  ['fechaFinalizacion', 'Fecha de finalización (ISO)'],
  ['ultimaActividad', 'Última actividad (ISO)'],
  ['departamento', 'Departamento'],
  ['numeroGalpones', 'Número de galpones'],
  ['areaGalponM2', 'Área por galpón (m²)'],
  ['rol', 'Rol'],
  ['accionSiguiente', 'Acción siguiente'],
  ['fechaCallback', 'Llamada agendada (ISO)'],
  ['senalCaliente', 'Señal de interés alto'],
  ['resultadoCierre', 'Resultado de cierre'],
] as const satisfies ReadonlyArray<readonly [keyof ProspectoVista, string]>

export type ProspectoParaExcel = Pick<ProspectoVista, typeof COLUMNAS[number][0]>

export function hojaDeProspectos(prospectos: readonly ProspectoParaExcel[]): HojaXlsx {
  return {
    nombre: 'Prospectos',
    filas: [
      COLUMNAS.map(([, titulo]) => ({ valor: titulo, estilo: 'titulo' })),
      ...prospectos.map((prospecto) => COLUMNAS.map(([campo]) => {
        const valor = prospecto[campo]
        return typeof valor === 'boolean' ? (valor ? 'Sí' : 'No') : valor
      })),
    ],
    anchos: COLUMNAS.map(([, titulo]) => Math.max(18, titulo.length + 2)),
  }
}
