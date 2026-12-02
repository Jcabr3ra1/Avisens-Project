import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Usuario } from '@shared/api'
import { DirectorioAsesores } from './DirectorioAsesores'

function asesor(id: number, nombre: string, extra: Partial<Usuario> = {}): Usuario {
  return {
    id,
    nombre_completo: nombre,
    activo: true,
    rol: { nombre: 'Administrador' },
    telefono: null,
    ...extra,
  } as Usuario
}

describe('DirectorioAsesores', () => {
  it('identifica el directorio con su encabezado y muestra horario y turnos', () => {
    const html = renderToStaticMarkup(createElement(DirectorioAsesores, { asesores: [] }))

    expect(html).toMatch(/<section[^>]+aria-labelledby="([^"]+)"[^>]*><h2 id="\1">Directorio de asesores<\/h2>/)
    expect(html).toContain('Lunes a sábado, 8:00–17:00 (hora de Colombia).')
    expect(html).toContain('se asignan por turnos')
    expect(html).toContain('No hay asesores activos.')
  })

  it('lista administradores activos y da nombre accesible al único enlace válido', () => {
    const html = renderToStaticMarkup(createElement(DirectorioAsesores, {
      asesores: [
        asesor(3, 'Sara', { telefono: '+1 300 555 0100' }),
        asesor(2, 'Luis'),
        asesor(1, 'Ana', { telefono: '+57 300 123 4567' }),
        asesor(4, 'Administrador inactivo', { activo: false }),
        asesor(5, 'Cliente', { rol: { nombre: 'Propietario' } as Usuario['rol'] }),
      ],
    }))

    expect(html).toContain('<ul><li><strong>Ana</strong>')
    expect(html).toContain('href="https://wa.me/573001234567" aria-label="WhatsApp de Ana"')
    expect(html).toContain('<li><strong>Luis</strong><span>WhatsApp no disponible</span></li>')
    expect(html).toContain('<li><strong>Sara</strong><span>WhatsApp no disponible</span></li>')
    expect(html.match(/<a\s/g)).toHaveLength(1)
    expect(html).not.toContain('Administrador inactivo')
    expect(html).not.toContain('Cliente')
  })
})
