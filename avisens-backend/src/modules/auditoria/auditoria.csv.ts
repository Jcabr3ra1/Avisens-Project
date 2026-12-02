import type { BitacoraAuditoria } from '@prisma/client';
import { neutralizarFormulaCsv } from '../../common/security/formula-csv';

type RegistroCsv = Pick<
  BitacoraAuditoria,
  'id' | 'fecha_hora' | 'accion' | 'entidad_afectada' | 'registro_id' | 'ip_origen' | 'user_agent'
> & {
  usuario: {
    nombre_completo: string;
    email: string | null;
    rol: { nombre: string };
    organizacion: { nombre: string } | null;
  } | null;
  revisado: boolean | null;
};

const COLUMNAS = [
  'ID', 'Fecha (UTC)', 'Usuario', 'Correo', 'Rol', 'Cliente', 'Acción',
  'Entidad', 'ID de registro', 'IP', 'Agente de usuario', 'Revisión',
];

function celda(valor: string | number | null | undefined): string {
  const texto = typeof valor === 'string' ? neutralizarFormulaCsv(valor) : String(valor ?? '');
  return `"${texto.replace(/"/g, '""')}"`;
}

export function crearCsvAuditoria(registros: RegistroCsv[]): string {
  const filas = registros.map((registro) => [
    registro.id,
    registro.fecha_hora.toISOString(),
    registro.usuario?.nombre_completo,
    registro.usuario?.email,
    registro.usuario?.rol.nombre,
    registro.usuario?.organizacion?.nombre,
    registro.accion,
    registro.entidad_afectada,
    registro.registro_id,
    registro.ip_origen,
    registro.user_agent,
    registro.revisado === null ? '' : registro.revisado ? 'Revisado' : 'Pendiente de revisión',
  ].map(celda).join(','));

  return `\uFEFF${[COLUMNAS.map(celda).join(','), ...filas].join('\r\n')}\r\n`;
}
