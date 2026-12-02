import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request } from 'express';
import { Observable, throwError } from 'rxjs';
import { catchError, tap } from 'rxjs/operators';
import { AuditoriaService } from './auditoria.service';
import { registrarAccesoDenegado } from './acceso-denegado';

const ACCION_POR_METODO: Record<string, string> = {
  POST: 'crear',
  PATCH: 'actualizar',
  PUT: 'actualizar',
  DELETE: 'eliminar',
};

const CAMPOS_SENSIBLES = [
  'password',
  'nueva_password',
  'password_temporal',
  'refresh_token',
  'access_token',
  'cambio_password_token',
  'token',
];

function limpiarCuerpo(body: unknown): Record<string, unknown> | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const copia = { ...(body as Record<string, unknown>) };
  for (const campo of CAMPOS_SENSIBLES) {
    if (campo in copia) copia[campo] = '***';
  }
  return copia;
}

interface PeticionAuditable extends Request {
  user?: { id: number };
}

@Injectable()
export class AuditoriaInterceptor implements NestInterceptor {
  constructor(private auditoria: AuditoriaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<PeticionAuditable>();
    const accionBase = ACCION_POR_METODO[req.method];

    const segmentos = req.path.split('/').filter((s) => s && s !== 'v1');
    const entidad = segmentos[0] ?? '';

    // El servicio registra esta revisión dentro de su propia transacción.
    const revision = req.method === 'POST' && entidad === 'auditoria' &&
      segmentos.length === 3 && segmentos[2] === 'revisar';
    // HU-40: los servicios también responden 403 (por ejemplo, un recurso de
    // otra organización pedido por su id). Esos intentos, de lectura o de
    // escritura, quedan en la auditoría igual que los que corta el guard.
    const registrarDenegado = catchError((error: unknown) => {
      if (error instanceof ForbiddenException) {
        registrarAccesoDenegado(this.auditoria, context);
      }
      return throwError(() => error);
    });

    if (!accionBase || entidad === 'ingest' || revision) {
      return next.handle().pipe(registrarDenegado);
    }

    return next.handle().pipe(
      registrarDenegado,
      tap((respuesta: unknown) => {
        if (entidad === 'auth' && req.path.includes('/refresh')) return;

        let accion = accionBase;
        let datosDespues = limpiarCuerpo(req.body);

        if (entidad === 'auth') {
          accion = req.path.includes('/logout') ? 'logout' : 'login';
          datosDespues = undefined;
        }

        const usuarioResp = (respuesta as { usuario?: { id?: number } } | null)
          ?.usuario?.id;
        const idParam = req.params?.id ? Number(req.params.id) : NaN;

        void this.auditoria.registrar({
          usuario_id: req.user?.id ?? usuarioResp ?? null,
          accion,
          entidad_afectada: entidad,
          registro_id: Number.isInteger(idParam) ? idParam : null,
          datos_despues: datosDespues,
          ip_origen: req.ip,
          user_agent: req.headers['user-agent'],
        });
      }),
    );
  }
}
