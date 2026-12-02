import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { QueryAuditoriaDto } from './dto/query-auditoria.dto';
import { paginate } from '../../common/pagination/paginate';
import { crearCsvAuditoria } from './auditoria.csv';

const ACCESO_DENEGADO = 'acceso_denegado';
const REVISION_SEGURIDAD = {
  accion: 'revisar_seguridad',
  entidad_afectada: 'bitacora_auditoria',
};
const incluirUsuario = {
  usuario: {
    select: {
      nombre_completo: true,
      email: true,
      rol: { select: { nombre: true } },
      organizacion: { select: { id: true, nombre: true } },
    },
  },
} satisfies Prisma.BitacoraAuditoriaInclude;
const ordenAuditoria = [
  { fecha_hora: 'desc' },
  { id: 'desc' },
] satisfies Prisma.BitacoraAuditoriaOrderByWithRelationInput[];

export interface EventoAuditoria {
  usuario_id?: number | null;
  accion: string;
  entidad_afectada: string;
  registro_id?: number | null;
  datos_despues?: unknown;
  ip_origen?: string;
  user_agent?: string;
}

@Injectable()
export class AuditoriaService {
  private readonly logger = new Logger(AuditoriaService.name);

  constructor(private prisma: PrismaService) {}

  async registrar(evento: EventoAuditoria): Promise<void> {
    try {
      await this.prisma.bitacoraAuditoria.create({
        data: {
          usuario_id: evento.usuario_id ?? null,
          accion: evento.accion,
          entidad_afectada: evento.entidad_afectada,
          registro_id: evento.registro_id ?? null,
          datos_despues:
            evento.datos_despues === undefined
              ? undefined
              : (evento.datos_despues as Prisma.InputJsonValue),
          ip_origen: evento.ip_origen,
          user_agent: evento.user_agent,
        },
      });
    } catch (error) {
      this.logger.error('No se pudo registrar la auditoria', error as Error);
    }
  }

  async listar(query: QueryAuditoriaDto) {
    const { page, limit } = query;
    const where = filtroAuditoria(query);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.bitacoraAuditoria.findMany({
        where,
        include: incluirUsuario,
        orderBy: ordenAuditoria,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.bitacoraAuditoria.count({ where }),
    ]);
    return paginate(await this.conEstadoRevision(data), total, page, limit);
  }

  async exportarCsv(query: QueryAuditoriaDto) {
    const registros = await this.prisma.bitacoraAuditoria.findMany({
      where: filtroAuditoria(query),
      select: {
        id: true,
        fecha_hora: true,
        accion: true,
        entidad_afectada: true,
        registro_id: true,
        ip_origen: true,
        user_agent: true,
        ...incluirUsuario,
      },
      orderBy: ordenAuditoria,
    });
    return crearCsvAuditoria(await this.conEstadoRevision(registros));
  }

  private async conEstadoRevision<T extends { id: number; accion: string }>(
    registros: T[],
  ) {
    const ids = registros
      .filter(({ accion }) => accion === ACCESO_DENEGADO)
      .map(({ id }) => id);
    const revisados = new Set<number>();
    const lote = 1000;
    for (let inicio = 0; inicio < ids.length; inicio += lote) {
      const revisiones = await this.prisma.bitacoraAuditoria.findMany({
        where: {
          ...REVISION_SEGURIDAD,
          registro_id: { in: ids.slice(inicio, inicio + lote) },
        },
        select: { registro_id: true },
      });
      for (const { registro_id } of revisiones) {
        if (registro_id !== null) revisados.add(registro_id);
      }
    }
    return registros.map((registro) => ({
      ...registro,
      revisado:
        registro.accion === ACCESO_DENEGADO ? revisados.has(registro.id) : null,
    }));
  }

  async revisar(
    id: number,
    autor: Pick<EventoAuditoria, 'ip_origen' | 'user_agent'> & { usuario_id: number },
  ) {
    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      throw new BadRequestException('ID de evento inválido');
    }

    return this.prisma.$transaction(
      async (tx) => {
        // El bloqueo del original serializa las revisiones concurrentes sin modificarlo.
        const [evento] = await tx.$queryRaw<Array<{ accion: string }>>`
          SELECT accion FROM bitacora_auditoria WHERE id = ${id} FOR UPDATE
        `;
        if (!evento) throw new NotFoundException('Evento de auditoría no encontrado');
        if (evento.accion !== ACCESO_DENEGADO) {
          throw new BadRequestException('Solo se pueden revisar eventos de acceso denegado');
        }

        const relacion = { ...REVISION_SEGURIDAD, registro_id: id };
        const existente = await tx.bitacoraAuditoria.findFirst({
          where: relacion,
          select: { id: true },
        });
        if (!existente) {
          await tx.bitacoraAuditoria.create({
            data: {
              ...relacion,
              usuario_id: autor.usuario_id,
              ip_origen: autor.ip_origen,
              user_agent: autor.user_agent,
            },
          });
        }
        return { id, revisado: true as const };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }

  async opciones() {
    const [acciones, entidades, usuarios, organizaciones, roles] = await Promise.all([
      this.prisma.bitacoraAuditoria.groupBy({
        by: ['accion'],
        _count: { _all: true },
        orderBy: { accion: 'asc' },
      }),
      this.prisma.bitacoraAuditoria.groupBy({
        by: ['entidad_afectada'],
        _count: { _all: true },
        orderBy: { entidad_afectada: 'asc' },
      }),
      this.prisma.usuario.findMany({
        where: { auditorias: { some: {} } },
        select: { id: true, nombre_completo: true },
        orderBy: { nombre_completo: 'asc' },
      }),
      this.prisma.organizacion.findMany({
        where: { usuarios: { some: { auditorias: { some: {} } } } },
        select: { id: true, nombre: true },
        orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.rol.findMany({
        where: { usuarios: { some: { auditorias: { some: {} } } } },
        select: { nombre: true },
        orderBy: { nombre: 'asc' },
      }),
    ]);
    return {
      acciones: acciones.map((fila) => fila.accion),
      entidades: entidades.map((fila) => fila.entidad_afectada),
      usuarios,
      organizaciones,
      roles: roles.map(({ nombre }) => nombre),
    };
  }
}

const ZONA_COLOMBIA = '-05:00';

export function filtroAuditoria(
  query: QueryAuditoriaDto,
): Prisma.BitacoraAuditoriaWhereInput {
  if (query.desde && query.hasta && query.desde > query.hasta) {
    throw new BadRequestException('La fecha desde debe ser anterior o igual a la fecha hasta');
  }
  const where: Prisma.BitacoraAuditoriaWhereInput = {};
  if (query.accion) where.accion = query.accion;
  if (query.entidad) where.entidad_afectada = query.entidad;
  if (query.usuario_id) where.usuario_id = query.usuario_id;
  if (query.organizacion_id || query.rol) {
    where.usuario = {
      is: {
        ...(query.organizacion_id && { organizacion_id: query.organizacion_id }),
        ...(query.rol && { rol: { is: { nombre: query.rol } } }),
      },
    };
  }
  if (query.desde || query.hasta) {
    where.fecha_hora = {
      ...(query.desde && {
        gte: new Date(`${query.desde}T00:00:00.000${ZONA_COLOMBIA}`),
      }),
      ...(query.hasta && {
        lte: new Date(`${query.hasta}T23:59:59.999${ZONA_COLOMBIA}`),
      }),
    };
  }
  return where;
}
