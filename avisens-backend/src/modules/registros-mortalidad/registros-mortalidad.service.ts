import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateRegistroMortalidadDto } from './dto/create-registro-mortalidad.dto';
import { UpdateRegistroMortalidadDto } from './dto/update-registro-mortalidad.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { paginate } from '../../common/pagination/paginate';
import { Solicitante } from '../../common/auth/acceso';
import {
  filtroRegistrosDeLote,
  verificarAccesoLote,
} from '../../common/auth/alcance';
import { validarImagenBinaria } from '../../common/media/validar-imagen';
import { AlertasService } from '../alertas/alertas.service';

const MORTALIDAD_SELECT = {
  id: true,
  lote_id: true,
  fecha: true,
  cantidad_aves: true,
  causa_presuntiva: true,
  disposicion: true,
  alerta_generada: true,
  usuario_id: true,
  // Quién hizo el registro: el historial lo muestra (HU-27, escenario 3).
  usuario: { select: { id: true, nombre_completo: true } },
  metodo_registro: true,
  observaciones: true,
  foto_mime_type: true,
  fecha_registro: true,
  lote: {
    select: {
      id: true,
      codigo: true,
      galpon: { select: { granja: { select: { propietario_id: true } } } },
    },
  },
} as const;

@Injectable()
export class RegistrosMortalidadService {
  private readonly logger = new Logger(RegistrosMortalidadService.name);

  constructor(
    private prisma: PrismaService,
    private alertas: AlertasService,
  ) {}

  // HU-27, escenario 2: después de guardar, el motor de alertas revisa si la
  // mortalidad del día o la acumulada del lote pasó el tope. Si falla, el
  // registro ya quedó guardado y solo se deja constancia en el log.
  private async evaluarAlerta<T extends { id: number; lote_id: number; fecha: Date }>(
    registro: T,
  ): Promise<T> {
    try {
      const alerta = await this.alertas.evaluarMortalidad(
        registro.lote_id,
        registro.fecha,
      );
      if (!alerta) return registro;
      await this.prisma.registroMortalidad.update({
        where: { id: registro.id },
        data: { alerta_generada: true },
      });
      return { ...registro, alerta_generada: true };
    } catch (error: unknown) {
      this.logger.error(
        JSON.stringify({
          evento: 'mortalidad.alerta.fallida',
          registro_id: registro.id,
          mensaje: error instanceof Error ? error.message : String(error),
        }),
      );
      return registro;
    }
  }

  private async validarLote(loteId: number, solicitante: Solicitante) {
    const lote = await this.prisma.lote.findUnique({
      where: { id: loteId },
      select: {
        id: true,
        galpon: { select: { granja: { select: { propietario_id: true } } } },
      },
    });

    if (!lote) throw new NotFoundException('Lote no encontrado');
    await verificarAccesoLote(
      this.prisma,
      loteId,
      solicitante,
      'Solo puedes registrar mortalidad de tus propios lotes',
      lote.galpon.granja.propietario_id,
    );
  }

  async crear(dto: CreateRegistroMortalidadDto, solicitante: Solicitante) {
    await this.validarLote(dto.lote_id, solicitante);

    const registro = await this.prisma.registroMortalidad.create({
      data: {
        lote_id: dto.lote_id,
        usuario_id: solicitante.id,
        fecha: new Date(dto.fecha),
        cantidad_aves: dto.cantidad_aves,
        causa_presuntiva: dto.causa_presuntiva,
        disposicion: dto.disposicion,
        metodo_registro: dto.metodo_registro,
        observaciones: dto.observaciones,
      },
      select: MORTALIDAD_SELECT,
    });
    return this.evaluarAlerta(registro);
  }

  async listar(solicitante: Solicitante, { page, limit }: PaginationQueryDto) {
    const where = filtroRegistrosDeLote(solicitante);

    const [data, total] = await this.prisma.$transaction([
      this.prisma.registroMortalidad.findMany({
        where,
        select: MORTALIDAD_SELECT,
        orderBy: { fecha: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.registroMortalidad.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }

  async obtener(id: number, solicitante: Solicitante) {
    const registro = await this.prisma.registroMortalidad.findUnique({
      where: { id },
      select: MORTALIDAD_SELECT,
    });

    if (!registro)
      throw new NotFoundException('Registro de mortalidad no encontrado');
    await verificarAccesoLote(
      this.prisma,
      registro.lote_id,
      solicitante,
      'Solo puedes ver mortalidad de tus propios lotes',
      registro.lote.galpon.granja.propietario_id,
    );
    return registro;
  }

  async actualizar(
    id: number,
    dto: UpdateRegistroMortalidadDto,
    solicitante: Solicitante,
  ) {
    await this.obtener(id, solicitante);

    if (dto.lote_id) {
      await this.validarLote(dto.lote_id, solicitante);
    }

    const registro = await this.prisma.registroMortalidad.update({
      where: { id },
      data: {
        lote_id: dto.lote_id,
        fecha: dto.fecha ? new Date(dto.fecha) : undefined,
        cantidad_aves: dto.cantidad_aves,
        causa_presuntiva: dto.causa_presuntiva,
        disposicion: dto.disposicion,
        metodo_registro: dto.metodo_registro,
        observaciones: dto.observaciones,
      },
      select: MORTALIDAD_SELECT,
    });
    return this.evaluarAlerta(registro);
  }

  async eliminar(id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);

    await this.prisma.registroMortalidad.delete({ where: { id } });
    return { id, eliminado: true };
  }

  async subirFoto(id: number, cuerpo: unknown, solicitante: Solicitante) {
    await this.obtener(id, solicitante);
    const { buffer, mimeType, tamano } = validarImagenBinaria(cuerpo);
    await this.prisma.registroMortalidad.update({
      where: { id },
      data: { foto: buffer, foto_mime_type: mimeType },
    });
    return { id, tiene_foto: true, mime_type: mimeType, tamano_bytes: tamano };
  }

  async obtenerFoto(id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);
    const registro = await this.prisma.registroMortalidad.findUnique({
      where: { id },
      select: { foto: true, foto_mime_type: true },
    });
    if (!registro?.foto || !registro.foto_mime_type) {
      throw new NotFoundException(
        'Este registro de mortalidad no tiene foto almacenada',
      );
    }
    return {
      buffer: Buffer.from(registro.foto),
      mimeType: registro.foto_mime_type,
    };
  }

  async eliminarFoto(id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);
    await this.prisma.registroMortalidad.update({
      where: { id },
      data: { foto: null, foto_mime_type: null },
    });
    return { id, tiene_foto: false };
  }
}
