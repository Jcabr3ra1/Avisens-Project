import type { ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AuditoriaService } from './auditoria.service';

/**
 * HU-40, escenario 1: cuando alguien intenta abrir un módulo que su rol no
 * permite (por el menú o por un enlace directo a la API), el servicio responde
 * 403 y el intento queda en la bitácora de auditoría con quién, qué ruta y
 * desde dónde. Lo usan RolesGuard, PermisosGuard y el interceptor de
 * auditoría (para los 403 que lanzan los servicios, como el acceso a un
 * recurso de otra organización).
 */
export const ACCION_ACCESO_DENEGADO = 'acceso_denegado';

interface PeticionConUsuario extends Request {
  user?: { id?: number; rol?: string };
}

export function registrarAccesoDenegado(
  auditoria: AuditoriaService | undefined,
  contexto: ExecutionContext,
): void {
  if (!auditoria || contexto.getType() !== 'http') return;
  const peticion = contexto.switchToHttp().getRequest<PeticionConUsuario>();
  const segmentos = peticion.path
    .split('/')
    .filter((segmento) => segmento && segmento !== 'v1');
  const idParam = Number(peticion.params?.id);
  void auditoria.registrar({
    usuario_id: peticion.user?.id ?? null,
    accion: ACCION_ACCESO_DENEGADO,
    entidad_afectada: segmentos[0] ?? '',
    registro_id: Number.isInteger(idParam) ? idParam : null,
    datos_despues: {
      metodo: peticion.method,
      ruta: peticion.path,
      rol: peticion.user?.rol ?? null,
    },
    ip_origen: peticion.ip,
    user_agent: peticion.headers['user-agent'],
  });
}
