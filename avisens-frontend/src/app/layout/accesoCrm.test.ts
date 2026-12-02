import { describe, expect, it, vi } from 'vitest'
import { registrarAccesoCrmDenegado } from './accesoCrm'

describe('HU-38 acceso directo a CRM', () => {
  it('solo registra una vez la navegación restringida aunque el efecto se repita', () => {
    const registrados = new Set<string>()
    const registrar = vi.fn()
    registrarAccesoCrmDenegado('/crm', 'Propietario', 'nav1', registrados, registrar)
    registrarAccesoCrmDenegado('/crm', 'Propietario', 'nav1', registrados, registrar)
    registrarAccesoCrmDenegado('/crm', 'Propietario', 'nav2', registrados, registrar)
    expect(registrar).toHaveBeenCalledTimes(2)
  })
  it.each([['/crm', 'Administrador'], ['/perfil', 'Operario'], ['/crm', null]])('omite %s con rol %s', (ruta, rol) => {
    const registrar = vi.fn()
    registrarAccesoCrmDenegado(ruta, rol, 'nav1', new Set(), registrar)
    expect(registrar).not.toHaveBeenCalled()
  })
})
