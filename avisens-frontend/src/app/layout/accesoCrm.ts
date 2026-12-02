export function registrarAccesoCrmDenegado(
  pathname: string,
  rol: string | null,
  navegacion: string,
  registrados: Set<string>,
  registrar: () => void,
): void {
  if (pathname !== '/crm' || (rol !== 'Propietario' && rol !== 'Operario')) return
  const clave = `${rol}:${navegacion}`
  if (registrados.has(clave)) return
  // Guardar antes de iniciar la petición evita duplicados por StrictMode.
  registrados.add(clave)
  if (registrados.size > 100) registrados.delete(registrados.values().next().value!)
  registrar()
}
