import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import AuditoriaPage from './AuditoriaPage'
import { useAuditoria } from './hooks/useAuditoria'

vi.mock('./hooks/useAuditoria', () => ({ useAuditoria: vi.fn() }))

describe('AuditoriaPage', () => {
  it('renderiza los filtros, el cliente y rol del evento, su revisión y la exportación', () => {
    vi.mocked(useAuditoria).mockReturnValue({
      registros: [{
        id: 4,
        accion: 'acceso_denegado',
        entidad_afectada: 'usuarios',
        fecha_hora: '2026-12-02T13:00:00Z',
        usuario_id: 8,
        usuario: {
          nombre_completo: 'Ana',
          email: null,
          rol: { nombre: 'Operario' },
          organizacion: { id: 2, nombre: 'Cliente Norte' },
        },
        registro_id: null,
        datos_antes: null,
        datos_despues: null,
        ip_origen: null,
        user_agent: null,
        revisado: false,
      }],
      pagina: 1,
      porPagina: 20,
      total: 1,
      totalPaginas: 1,
      ultimaActividad: null,
      cargando: false,
      error: '',
      filtros: { rol: 'Operario', organizacion_id: 2 },
      opciones: {
        acciones: [],
        entidades: [],
        usuarios: [],
        organizaciones: [{ id: 2, nombre: 'Cliente Norte' }],
        roles: ['Operario'],
      },
      cambiarPagina: vi.fn(),
      cambiarFiltros: vi.fn(),
      limpiarFiltros: vi.fn(),
      revisar: vi.fn(),
      recargar: vi.fn(),
    })

    const html = renderToStaticMarkup(createElement(AuditoriaPage))
    expect(html).toContain('<option value="2" selected="">Cliente Norte</option>')
    expect(html).toContain('<option value="Operario" selected="">Operario</option>')
    expect(html).toContain('<td>Operario</td><td>Cliente Norte</td>')
    expect(html).toContain('Pendiente de revisión')
    expect(html).toContain('Exportar CSV')
  })
})
