import { ROL_ADMIN } from '@shared/auth/permisos'
import type { Usuario } from '@shared/api'

export function asesoresPosibles(usuarios: Usuario[]): Usuario[] {
  return usuarios.filter(
    (usuario) => usuario.activo && usuario.rol?.nombre === ROL_ADMIN,
  )
}

export function enlaceWhatsAppAsesor(telefono: string | null): string | null {
  const numero = telefono?.trim().replace(/[\s().-]/g, '')
  if (!numero) return null

  const nacional = numero.replace(/^(?:\+57|0057|57)(?=\d{10}$)/, '')
  if (!/^(?:3\d{9}|60[1245678]\d{7})$/.test(nacional)) return null

  return `https://wa.me/57${nacional}`
}
