type ControladorNombrable = {
  nombre?: string | null
  codigo_topic: string
}

// GAL-000001-ESP32-001 -> "01"; si el código no sigue ese formato, ''.
export function numeroControlador(codigo: string): string {
  const coincide = /-ESP32-(\d+)$/.exec(codigo)
  if (!coincide) return ''
  return coincide[1].replace(/^0+(?=\d)/, '').padStart(2, '0')
}

// Nombre propio si lo hay; si no, "ESP32 01" (con "Galpón X · " delante cuando
// se pasa el nombre del galpón). El código único no se toca.
export function nombreControlador(controlador: ControladorNombrable, galponNombre?: string | null): string {
  const propio = controlador.nombre?.trim()
  if (propio && propio !== controlador.codigo_topic && propio.toUpperCase() !== 'ESP32') return propio
  const numero = numeroControlador(controlador.codigo_topic)
  const base = numero ? `ESP32 ${numero}` : controlador.codigo_topic
  const galpon = galponNombre?.trim()
  return galpon ? `${galpon} · ${base}` : base
}
