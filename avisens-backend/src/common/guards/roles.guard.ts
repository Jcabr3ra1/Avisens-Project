import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuditoriaService } from '../../modules/auditoria/auditoria.service';
import { registrarAccesoDenegado } from '../../modules/auditoria/acceso-denegado';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    @Optional() private auditoria?: AuditoriaService,
  ) {}

  canActivate(ctx: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!required) return true;

    const { user } = ctx.switchToHttp().getRequest<{ user: { rol: string } }>();
    const permitido = required.includes(user.rol);
    // HU-40: el intento rechazado queda en la auditoría.
    if (!permitido) registrarAccesoDenegado(this.auditoria, ctx);
    return permitido;
  }
}
