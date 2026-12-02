import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Prospecto } from '@prisma/client';
import { ROLES } from '../../common/auth/roles';
import { PrismaService } from '../../prisma/prisma.service';

type Calificacion = Pick<
  Prospecto,
  | 'puntaje_total'
  | 'clasificacion'
  | 'accion_siguiente'
  | 'senal_caliente'
  | 'pregunta_actual'
> &
  Pick<Partial<Prospecto>, 'fecha_callback'>;

@Injectable()
export class RotacionAsesoresService {
  constructor(private readonly prisma: PrismaService) {}

  async cerrarCalificacion(id: number, calificacion: Calificacion) {
    return this.prisma.$transaction(
      async (tx) => {
        const [rol] = await tx.$queryRaw<Array<{ id: number }>>`
          SELECT id FROM roles WHERE nombre = ${ROLES.ADMINISTRADOR} FOR UPDATE
        `;

        // El cierre repetido también debe ser idempotente si falta el rol.
        await tx.$queryRaw`SELECT id FROM prospectos WHERE id = ${id} FOR UPDATE`;
        const actual = await tx.prospecto.findUnique({ where: { id } });
        if (!actual) throw new NotFoundException('Prospecto no encontrado');
        if (
          actual.estado === 'cancelado' ||
          (actual.fecha_finalizacion !== null &&
            actual.pregunta_actual === calificacion.pregunta_actual)
        ) {
          return { prospecto: actual, cerradoAhora: false };
        }

        const equipo =
          rol && actual.asesor_asignado_id === null
            ? await tx.usuario.findMany({
                where: { rol_id: rol.id, activo: true },
                orderBy: { id: 'asc' },
                select: { id: true },
              })
            : [];

        const ultimo = equipo.length
          ? await tx.bitacoraAuditoria.findFirst({
              where: {
                accion: 'asignacion_por_turnos',
                entidad_afectada: 'prospectos',
              },
              orderBy: { id: 'desc' },
              select: { datos_despues: true },
            })
          : null;

        const datosTurno = ultimo?.datos_despues;
        const ultimoAsesor =
          datosTurno &&
          typeof datosTurno === 'object' &&
          !Array.isArray(datosTurno) &&
          typeof datosTurno.asesor_id === 'number'
            ? datosTurno.asesor_id
            : 0;
        const asesorId =
          actual.asesor_asignado_id ??
          equipo.find((asesor) => asesor.id > ultimoAsesor)?.id ??
          equipo[0]?.id ??
          null;

        const prospecto = await tx.prospecto.update({
          where: { id },
          data: {
            ...calificacion,
            estado: asesorId === null ? 'calificado' : 'asignado',
            asesor_asignado_id: asesorId,
            fecha_finalizacion: new Date(Date.now()),
          },
        });

        // El turno no depende del estado ni de las fechas editables del prospecto.
        // El bloqueo del rol serializa la lectura y escritura de este marcador.
        if (actual.asesor_asignado_id === null && asesorId !== null) {
          await tx.bitacoraAuditoria.create({
            data: {
              accion: 'asignacion_por_turnos',
              entidad_afectada: 'prospectos',
              registro_id: id,
              datos_despues: { asesor_id: asesorId },
            },
          });
        }
        return { prospecto, cerradoAhora: true };
      },
      // La lectura posterior a la espera del bloqueo ve el cierre anterior.
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
