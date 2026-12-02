import { describe, expect, it } from 'vitest'
import type { Usuario } from '@shared/api'
import { asesoresPosibles, enlaceWhatsAppAsesor } from './asesores'

function usuario(id: number, rol: string, activo = true): Usuario {
  return { id, activo, nombre_completo: `Usuario ${id}`, rol: { nombre: rol } } as Usuario
}

describe('asesoresPosibles', () => {
  it('solo ofrece administradores', () => {
    const posibles = asesoresPosibles([
      usuario(1, 'Administrador'),
      usuario(2, 'Propietario'),
      usuario(3, 'Operario'),
    ])
    expect(posibles.map((item) => item.id)).toEqual([1])
  })

  it('un administrador desactivado no puede atender a nadie', () => {
    const posibles = asesoresPosibles([
      usuario(1, 'Administrador', false),
      usuario(2, 'Administrador'),
    ])
    expect(posibles.map((item) => item.id)).toEqual([2])
  })

  it('aguanta que el usuario llegue sin rol', () => {
    const sinRol = { id: 9, activo: true } as Usuario
    expect(asesoresPosibles([sinRol])).toEqual([])
  })
})

describe('enlaceWhatsAppAsesor', () => {
  it.each(['300 123 4567', '+57 (300) 123-4567', '573001234567', '0057 3001234567'])(
    'normaliza %s al formato internacional',
    (telefono) => expect(enlaceWhatsAppAsesor(telefono)).toBe('https://wa.me/573001234567'),
  )

  it('acepta un fijo colombiano con indicativo', () => {
    expect(enlaceWhatsAppAsesor('601 234 5678')).toBe('https://wa.me/576012345678')
  })

  it.each([null, ' ', '1234567', '+1 3001234567', '++573001234567', '3001234567?x=1'])(
    'omite el enlace para %s',
    (telefono) => expect(enlaceWhatsAppAsesor(telefono)).toBeNull(),
  )
})
