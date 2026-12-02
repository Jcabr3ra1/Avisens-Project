import { describe, expect, it } from 'vitest'
import type { FormularioConversion } from './conversion'
import { errorDelPaso } from './conversionGuiada'

const completo: FormularioConversion = {
  nombre_completo: 'Luisa Fernanda Rojas',
  cedula: '1067123456',
  email: '',
  telefono: '3001112233',
  organizacion_nombre: '',
  organizacion_nit: '900123456-7',
  organizacion_plan: 'basic',
  granja_nombre: 'Avícola San Rafael',
  granja_municipio: 'Cereté',
}

describe('errorDelPaso', () => {
  it('un formulario completo no tiene errores en ningún paso', () => {
    for (const paso of ['propietario', 'granja', 'acceso', 'confirmar'] as const) {
      expect(errorDelPaso(completo, paso)).toBeNull()
    }
  })

  it('el paso del propietario solo se detiene por sus propios campos', () => {
    const sinCedula = { ...completo, cedula: '' }
    expect(errorDelPaso(sinCedula, 'propietario')?.campo).toBe('cedula')
    const sinGranja = { ...completo, granja_nombre: '' }
    expect(errorDelPaso(sinGranja, 'propietario')).toBeNull()
    expect(errorDelPaso(sinGranja, 'granja')?.campo).toBe('granja_nombre')
  })

  it('el paso de acceso permite credenciales automáticas y valida el correo opcional', () => {
    expect(errorDelPaso(completo, 'acceso')).toBeNull()
    expect(errorDelPaso({ ...completo, email: 'sin-arroba' }, 'acceso')?.campo).toBe('email')
  })

  it('confirmar vuelve a revisar todo', () => {
    expect(errorDelPaso({ ...completo, nombre_completo: '' }, 'confirmar')?.campo).toBe('nombre_completo')
  })
})
