import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import { ROLES } from '../../common/auth/roles';
import { AuditoriaService } from '../auditoria/auditoria.service';

@Injectable()
export class ProspectosAccesoGuard implements CanActivate {
  constructor(private readonly auditoria: AuditoriaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { user?: { id: number; rol: string } }>();
    if (req.user?.rol === ROLES.ADMINISTRADOR) return true;
    if (req.user && [ROLES.PROPIETARIO as string, ROLES.OPERARIO as string].includes(req.user.rol)) {
      await this.auditoria.registrar({
        usuario_id: req.user.id,
        accion: 'acceso_denegado',
        entidad_afectada: 'prospectos',
        datos_despues: { rol: req.user.rol, ruta: req.path },
        ip_origen: req.ip,
        user_agent: req.headers['user-agent'],
      });
    }
    throw new ForbiddenException(
      'Solo el Administrador puede acceder a los prospectos',
    );
  }
}
