import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { RolesGuard } from './roles.guard';
import { PermisosGuard } from './permisos.guard';
import { AuditoriaService } from '../../modules/auditoria/auditoria.service';
import { ROLES } from '../auth/roles';

describe('Guards de rol: HU-40, el intento denegado queda en la auditoría', () => {
  const registrar = jest.fn();
  const auditoria = { registrar } as unknown as AuditoriaService;

  const contexto = (rol: string): ExecutionContext =>
    ({
      getType: () => 'http',
      getHandler: () => undefined,
      getClass: () => undefined,
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          path: '/v1/movimientos-financieros',
          params: {},
          headers: {},
          ip: '10.0.0.2',
          user: { id: 8, rol },
        }),
      }),
    }) as unknown as ExecutionContext;

  const reflector = (requeridos: unknown) =>
    ({ getAllAndOverride: () => requeridos }) as unknown as Reflector;

  afterEach(() => jest.clearAllMocks());

  it('RolesGuard rechaza al Operario en Finanzas y lo registra', () => {
    const guard = new RolesGuard(
      reflector([ROLES.ADMINISTRADOR, ROLES.PROPIETARIO]),
      auditoria,
    );
    expect(guard.canActivate(contexto(ROLES.OPERARIO))).toBe(false);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        usuario_id: 8,
        accion: 'acceso_denegado',
        entidad_afectada: 'movimientos-financieros',
        datos_despues: {
          metodo: 'GET',
          ruta: '/v1/movimientos-financieros',
          rol: ROLES.OPERARIO,
        },
      }),
    );
  });

  it('RolesGuard deja pasar al rol permitido sin registrar nada', () => {
    const guard = new RolesGuard(reflector([ROLES.PROPIETARIO]), auditoria);
    expect(guard.canActivate(contexto(ROLES.PROPIETARIO))).toBe(true);
    expect(registrar).not.toHaveBeenCalled();
  });

  it('RolesGuard funciona sin auditoría disponible', () => {
    const guard = new RolesGuard(reflector([ROLES.PROPIETARIO]));
    expect(guard.canActivate(contexto(ROLES.OPERARIO))).toBe(false);
  });

  it('PermisosGuard también registra el rechazo', () => {
    const guard = new PermisosGuard(
      reflector(['permiso-que-nadie-tiene']),
      auditoria,
    );
    expect(guard.canActivate(contexto(ROLES.OPERARIO))).toBe(false);
    expect(registrar).toHaveBeenCalledWith(
      expect.objectContaining({ accion: 'acceso_denegado', usuario_id: 8 }),
    );
  });
});
