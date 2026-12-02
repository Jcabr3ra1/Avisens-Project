import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { rolTienePermisos, type Permiso } from '../auth/permisos';
import { PERMISOS_KEY } from '../decorators/permisos.decorator';
import { AuditoriaService } from '../../modules/auditoria/auditoria.service';
import { registrarAccesoDenegado } from '../../modules/auditoria/acceso-denegado';

@Injectable()
export class PermisosGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    @Optional() private auditoria?: AuditoriaService,
  ) {}

  canActivate(contexto: ExecutionContext): boolean {
    const requeridos = this.reflector.getAllAndOverride<Permiso[]>(
      PERMISOS_KEY,
      [contexto.getHandler(), contexto.getClass()],
    );
    if (!requeridos?.length) return true;

    const peticion = contexto.switchToHttp().getRequest<{
      user?: { rol?: string };
    }>();
    const permitido = rolTienePermisos(peticion.user?.rol ?? '', requeridos);
    // HU-40: el intento rechazado queda en la auditoría.
    if (!permitido) registrarAccesoDenegado(this.auditoria, contexto);
    return permitido;
  }
}
