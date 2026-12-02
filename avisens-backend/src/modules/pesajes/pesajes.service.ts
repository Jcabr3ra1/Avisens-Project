import { Injectable, NotFoundException } from '@nestjs/common';
import type { SexoCurva } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { diaDeVidaDeFecha } from '../../common/fechas/dias-de-vida';
import { CreatePesajeDto } from './dto/create-pesaje.dto';
import { UpdatePesajeDto } from './dto/update-pesaje.dto';
import { PaginationQueryDto } from '../../common/pagination/pagination-query.dto';
import { paginate } from '../../common/pagination/paginate';
import { Solicitante } from '../../common/auth/acceso';
import {
  filtroRegistrosDeLote,
  verificarAccesoLote,
} from '../../common/auth/alcance';

const PESAJE_SELECT = {
  id: true,
  lote_id: true,
  fecha: true,
  peso_promedio_g: true,
  cantidad_aves_pesadas: true,
  peso_minimo_g: true,
  peso_maximo_g: true,
  peso_objetivo_g: true,
  alerta_generada: true,
  usuario_id: true,
  metodo_registro: true,
  observaciones: true,
  fecha_registro: true,
  lote: {
    select: {
      id: true,
      codigo: true,
      galpon: {
        select: {
          granja: {
            select: {
              propietario_id: true,
            },
          },
        },
      },
    },
  },
} as const;

/**
 * HU-26, escenario 2: un pesaje que se aleja más de ±7 % del peso esperado
 * queda marcado (alerta_generada) para pintarlo en rojo con su recomendación.
 */
export const TOLERANCIA_PESO = 0.07;

// Peso esperado de la curva para un día de vida: el punto de ese día o, si la
// curva no lo trae, la recta entre los dos puntos que lo rodean. Fuera de la
// curva no se inventa un valor.
export function pesoEsperadoDelDia(
  puntos: Array<{ dia: number; peso: number }>,
  dia: number,
): number | null {
  const exacto = puntos.find((punto) => punto.dia === dia);
  if (exacto) return exacto.peso;
  const antes = [...puntos].reverse().find((punto) => punto.dia < dia);
  const despues = puntos.find((punto) => punto.dia > dia);
  if (!antes || !despues) return null;
  const avance = (dia - antes.dia) / (despues.dia - antes.dia);
  return Math.round(antes.peso + (despues.peso - antes.peso) * avance);
}

export function fueraDeTolerancia(
  pesoG: number,
  objetivoG: number | null | undefined,
): boolean {
  if (!objetivoG || objetivoG <= 0) return false;
  return Math.abs(pesoG - objetivoG) / objetivoG > TOLERANCIA_PESO;
}

@Injectable()
export class PesajesService {
  constructor(private prisma: PrismaService) {}

  private async validarLote(loteId: number, solicitante: Solicitante) {
    const lote = await this.prisma.lote.findUnique({
      where: { id: loteId },
      select: {
        id: true,
        fecha_ingreso: true,
        sexo: true,
        linea_genetica_id: true,
        galpon: {
          select: {
            granja: {
              select: {
                propietario_id: true,
              },
            },
          },
        },
      },
    });

    if (!lote) throw new NotFoundException('Lote no encontrado');
    await verificarAccesoLote(
      this.prisma,
      loteId,
      solicitante,
      ' Solo puedes registrar pesajes de tus propios lotes',
      lote.galpon.granja.propietario_id,
    );
    return lote;
  }

  /**
   * HU-26, escenario 1: la desviación se calcula frente al peso esperado
   * para el día de vida. Si quien registra no escribe un peso objetivo, se
   * toma el de la curva genética vigente del lote (su línea y su sexo).
   */
  private async pesoEsperado(
    lote: {
      fecha_ingreso?: Date | null;
      sexo?: string | null;
      linea_genetica_id?: number | null;
    },
    fecha: Date,
  ): Promise<number | null> {
    if (!lote.linea_genetica_id || !lote.fecha_ingreso) return null;
    const curva = await this.prisma.curvaGeneticaVersion.findFirst({
      where: {
        linea_genetica_id: lote.linea_genetica_id,
        sexo: (lote.sexo ?? 'mixto') as SexoCurva,
        vigente: true,
      },
      select: {
        puntos: {
          orderBy: { dia: 'asc' },
          select: { dia: true, peso_esperado_g: true },
        },
      },
    });
    if (!curva) return null;
    return pesoEsperadoDelDia(
      curva.puntos.map((punto) => ({
        dia: punto.dia,
        peso: Number(punto.peso_esperado_g),
      })),
      diaDeVidaDeFecha(lote.fecha_ingreso, fecha),
    );
  }

  async crear(dto: CreatePesajeDto, solicitante: Solicitante) {
    const lote = await this.validarLote(dto.lote_id, solicitante);
    const fecha = new Date(dto.fecha);
    const objetivo =
      dto.peso_objetivo_g ?? (await this.pesoEsperado(lote, fecha)) ?? undefined;

    return this.prisma.pesaje.create({
      data: {
        lote_id: dto.lote_id,
        usuario_id: solicitante.id,
        fecha,
        peso_promedio_g: dto.peso_promedio_g,
        cantidad_aves_pesadas: dto.cantidad_aves_pesadas,
        peso_minimo_g: dto.peso_minimo_g,
        peso_maximo_g: dto.peso_maximo_g,
        peso_objetivo_g: objetivo,
        alerta_generada: fueraDeTolerancia(dto.peso_promedio_g, objetivo),
        metodo_registro: dto.metodo_registro,
        observaciones: dto.observaciones,
      },
      select: PESAJE_SELECT,
    });
  }
  async listar(solicitante: Solicitante, { page, limit }: PaginationQueryDto) {
    const where = filtroRegistrosDeLote(solicitante);

    const [data, total] = await this.prisma.$transaction([
      this.prisma.pesaje.findMany({
        where,
        select: PESAJE_SELECT,
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.pesaje.count({ where }),
    ]);

    return paginate(data, total, page, limit);
  }

  async obtener(id: number, solicitante: Solicitante) {
    const pesaje = await this.prisma.pesaje.findUnique({
      where: { id },
      select: PESAJE_SELECT,
    });

    if (!pesaje) throw new NotFoundException('Pesaje no encontrado');
    await verificarAccesoLote(
      this.prisma,
      pesaje.lote_id,
      solicitante,
      'Solo puedes ver pesajes de tus propios lotes',
      pesaje.lote.galpon.granja.propietario_id,
    );
    return pesaje;
  }
  async actualizar(id: number, dto: UpdatePesajeDto, solicitante: Solicitante) {
    const actual = await this.obtener(id, solicitante);

    if (dto.lote_id) {
      await this.validarLote(dto.lote_id, solicitante);
    }

    // Al corregir el peso o el objetivo, la marca de desviación se recalcula.
    const peso = dto.peso_promedio_g ?? actual.peso_promedio_g;
    const objetivo =
      dto.peso_objetivo_g !== undefined ? dto.peso_objetivo_g : actual.peso_objetivo_g;

    return this.prisma.pesaje.update({
      where: { id },
      data: {
        lote_id: dto.lote_id,
        fecha: dto.fecha ? new Date(dto.fecha) : undefined,
        peso_promedio_g: dto.peso_promedio_g,
        cantidad_aves_pesadas: dto.cantidad_aves_pesadas,
        peso_minimo_g: dto.peso_minimo_g,
        peso_maximo_g: dto.peso_maximo_g,
        peso_objetivo_g: dto.peso_objetivo_g,
        alerta_generada: fueraDeTolerancia(peso, objetivo),
        metodo_registro: dto.metodo_registro,
        observaciones: dto.observaciones,
      },
      select: PESAJE_SELECT,
    });
  }

  async eliminar(id: number, solicitante: Solicitante) {
    await this.obtener(id, solicitante);

    await this.prisma.pesaje.delete({ where: { id } });
    return { id, eliminado: true };
  }
}
