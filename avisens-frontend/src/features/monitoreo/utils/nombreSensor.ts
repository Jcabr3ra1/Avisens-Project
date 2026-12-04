// Nombre visible de un sensor. El código interno (con su sufijo aleatorio) nunca se muestra:
// <PREFIJO>-G<galpón>[-<sufijo>] se ve como <PREFIJO>-G<galpón>, y si hay varios
// iguales en el galpón, como <PREFIJO>-G<galpón>-1, -2, … ordenados por id.
const BASE_CODIGO = /^(.+?-G\d+)(?:-.*)?$/i

export function baseNombreSensor(codigo: string): string {
  const limpio = codigo.trim()
  const coincide = BASE_CODIGO.exec(limpio)
  return coincide ? coincide[1] : limpio
}

export function construirNombresSensor(
  sensores: ReadonlyArray<{ id: number; codigo: string }>,
): Map<number, string> {
  const grupos = new Map<string, number[]>()
  for (const sensor of [...sensores].sort((a, b) => a.id - b.id)) {
    const base = baseNombreSensor(sensor.codigo)
    const ids = grupos.get(base) ?? []
    ids.push(sensor.id)
    grupos.set(base, ids)
  }
  const nombres = new Map<number, string>()
  grupos.forEach((ids, base) => {
    ids.forEach((id, indice) => nombres.set(id, ids.length === 1 ? base : `${base}-${indice + 1}`))
  })
  return nombres
}
