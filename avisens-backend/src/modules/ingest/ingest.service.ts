import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { IngestDto } from './dto/ingest.dto';
import type { DispositivoAutenticado } from '../../common/guards/device-token.guard';
import { ObservabilityService } from '../../common/observability/observability.service';
import { AlertasService } from '../alertas/alertas.service';
import { clasificarFalloAlerta } from '../../common/errores/clasificar-error';
import {
  OrdenesActuadoresService,
  type OrdenParaDispositivo,
} from '../ordenes-actuadores/ordenes-actuadores.service';
import {
  GPIO_DHT22,
  claveTipoConexion,
} from '../sensores/conexion-sensor';
import { esCanalRele, esReleControlable } from '../sensores/reles';
import { FirmwareService } from '../firmware/firmware.service';

interface MedicionNueva {
  sensor_id: number;
  valor: number;
  calidad?: string;
  fecha_hora: Date;
}

@Injectable()
export class IngestService {
  private readonly logger = new Logger(IngestService.name);

  constructor(
    private prisma: PrismaService,
    private observability: ObservabilityService,
    private alertas: AlertasService,
    private ordenes: OrdenesActuadoresService,
    private firmware: FirmwareService,
  ) {}

  async configuracion(
    dispositivo: DispositivoAutenticado,
    versionFirmware?: string,
  ) {
    if (versionFirmware && /^[\w.-]{1,32}$/.test(versionFirmware)) {
      await this.prisma.dispositivo.updateMany({
        where: {
          id: dispositivo.id,
          OR: [
            { version_firmware: null },
            { version_firmware: { not: versionFirmware } },
          ],
        },
        data: { version_firmware: versionFirmware },
      });
    }
    const sensores = await this.prisma.sensor.findMany({
      where: {
        dispositivo_id: dispositivo.id,
        galpon_id: dispositivo.galpon_id,
        estado: 'activo',
        canal: { not: null },
      },
      select: { tipo: true, canal: true, modelo: true },
      orderBy: { canal: 'asc' },
    });
    const conexiones = new Map<
      string,
      { canal: string; modelo: 'DHT22'; gpio: number }
    >();
    for (const sensor of sensores) {
      const pin = /^gpio:(\d+)$/.exec(sensor.canal ?? '');
      if (
        !pin ||
        !GPIO_DHT22.includes(Number(pin[1])) ||
        sensor.modelo?.toUpperCase() !== 'DHT22' ||
        !['temperatura', 'humedad'].includes(sensor.tipo)
      )
        continue;
      conexiones.set(sensor.canal!, {
        canal: sensor.canal!,
        modelo: 'DHT22',
        gpio: Number(pin[1]),
      });
    }
    return {
      version: 1,
      controlador: dispositivo.codigo_topic,
      conexiones: [...conexiones.values()],
      firmware: await this.firmware.vigente(),
    };
  }

  async registrar(
    dto: IngestDto,
    dispositivo: DispositivoAutenticado,
    ipPeticion?: string,
  ) {
    if (dto.id_lote) {
      const anterior = await this.prisma.ingestaDispositivo.findUnique({
        where: {
          dispositivo_id_clave_idempotencia: {
            dispositivo_id: dispositivo.id,
            clave_idempotencia: dto.id_lote,
          },
        },
      });
      if (anterior) {
        await this.actualizarHeartbeat(
          dispositivo.id,
          dto.ip_local ?? ipPeticion,
        );
        return {
          ...this.respuestaDuplicada(anterior),
          ordenes: await this.sincronizarOrdenes(dispositivo.id, dto),
        };
      }
    }

    const sensores = await this.prisma.sensor.findMany({
      where: {
        dispositivo_id: dispositivo.id,
        galpon_id: dispositivo.galpon_id,
        estado: 'activo',
      },
      select: {
        id: true,
        codigo: true,
        tipo: true,
        canal: true,
        unidad_medida: true,
      },
    });
    const idPorCodigo = new Map(sensores.map((s) => [s.codigo, s.id]));
    const idPorConexion = new Map(
      sensores
        .filter((s) => typeof s.canal === 'string' && !esCanalRele(s.canal))
        .map((s) => [`${claveTipoConexion(s.tipo)}:${s.canal}`, s.id]),
    );
    // Un relé se resuelve solo por canal: su `tipo` en la base es el nombre
    // visible y no participa en la identidad. Solo relés de ESTE ESP32 (el
    // del token), así que "rele:k1" de otro dispositivo nunca coincide.
    const idPorCanalRele = new Map(
      sensores
        .filter((s) => esCanalRele(s.canal) && esReleControlable(s))
        .map((s) => [s.canal!, s.id]),
    );

    const fechaMedicion = dto.fecha_dispositivo
      ? new Date(dto.fecha_dispositivo)
      : new Date();
    const aInsertar: MedicionNueva[] = [];
    const ignoradas: string[] = [];
    const incluidos = new Set<number>();
    for (const lectura of dto.lecturas) {
      const esRele =
        lectura.codigo === undefined && esCanalRele(lectura.canal);
      const identidad = esRele
        ? lectura.canal!
        : (lectura.codigo ?? `${lectura.tipo}:${lectura.canal}`);
      const sensorId =
        lectura.codigo !== undefined
          ? idPorCodigo.get(lectura.codigo)
          : esRele
            ? idPorCanalRele.get(identidad)
            : idPorConexion.get(identidad);
      if (sensorId === undefined) {
        ignoradas.push(identidad);
        continue;
      }
      if (incluidos.has(sensorId))
        throw new BadRequestException(
          'Un sensor no puede aparecer dos veces en el mismo lote',
        );
      incluidos.add(sensorId);
      aInsertar.push({
        sensor_id: sensorId,
        valor: lectura.valor,
        calidad: lectura.calidad,
        fecha_hora: fechaMedicion,
      });
    }

    const claveIdempotencia = dto.id_lote ?? `legacy-${randomUUID()}`;
    const ipOrigen = dto.ip_local ?? ipPeticion;

    try {
      await this.prisma.$transaction([
        this.prisma.ingestaDispositivo.create({
          data: {
            dispositivo_id: dispositivo.id,
            clave_idempotencia: claveIdempotencia,
            fecha_dispositivo: dto.fecha_dispositivo
              ? new Date(dto.fecha_dispositivo)
              : undefined,
            ip_origen: ipOrigen,
            cantidad_recibida: dto.lecturas.length,
            cantidad_registrada: aInsertar.length,
            codigos_ignorados: ignoradas,
          },
        }),
        this.prisma.medicion.createMany({ data: aInsertar }),
        this.operacionHeartbeat(dispositivo.id, ipOrigen),
      ]);
    } catch (error: unknown) {
      if (dto.id_lote && this.esConflictoUnico(error)) {
        const anterior = await this.prisma.ingestaDispositivo.findUnique({
          where: {
            dispositivo_id_clave_idempotencia: {
              dispositivo_id: dispositivo.id,
              clave_idempotencia: dto.id_lote,
            },
          },
        });
        if (anterior) {
          await this.actualizarHeartbeat(dispositivo.id, ipOrigen);
          return {
            ...this.respuestaDuplicada(anterior),
            ordenes: await this.sincronizarOrdenes(dispositivo.id, dto),
          };
        }
      }
      throw error;
    }

    this.logger.log(
      JSON.stringify({
        evento: 'iot.ingesta',
        dispositivo_id: dispositivo.id,
        lote: claveIdempotencia,
        recibidas: dto.lecturas.length,
        registradas: aInsertar.length,
        ignoradas: ignoradas.length,
      }),
    );
    this.observability.registrarIngesta(aInsertar.length);
    const resultadosAlertas = await Promise.allSettled(
      aInsertar.map((medicion) =>
        this.alertas.evaluarLectura(
          medicion.sensor_id,
          medicion.valor,
          medicion.fecha_hora,
        ),
      ),
    );

    const sensoresConFallo: number[] = [];
    const porClasificacion: Record<string, number> = {};
    resultadosAlertas.forEach((resultado, indice) => {
      if (resultado.status !== 'rejected') return;
      sensoresConFallo.push(aInsertar[indice].sensor_id);
      const { clasificacion } = clasificarFalloAlerta(resultado.reason);
      porClasificacion[clasificacion] =
        (porClasificacion[clasificacion] ?? 0) + 1;
    });

    if (sensoresConFallo.length > 0) {
      this.logger.error(
        JSON.stringify({
          evento: 'iot.alerta.fallida',
          dispositivo_id: dispositivo.id,
          mediciones_guardadas: aInsertar.length,
          alertas_fallidas: sensoresConFallo.length,
          sensores: sensoresConFallo,
          clasificacion: porClasificacion,
        }),
      );
    }

    return {
      id_lote: claveIdempotencia,
      duplicada: false,
      registradas: aInsertar.length,
      ignoradas,
      ordenes: await this.sincronizarOrdenes(dispositivo.id, dto),
    };
  }

  // Confirmaciones que trae este ciclo + órdenes por entregar en la
  // respuesta. Igual que las alertas, un fallo aquí no tumba la ingesta: las
  // mediciones ya quedaron guardadas, y las órdenes siguen pendientes (o
  // expiran) hasta el próximo ciclo.
  private async sincronizarOrdenes(
    dispositivoId: number,
    dto: IngestDto,
  ): Promise<OrdenParaDispositivo[]> {
    try {
      const sesion = await this.ordenes.procesarReporte(
        dispositivoId,
        dto.resultados_ordenes,
        dto.estados_reles,
        dto.arranque_id,
      );
      // Un envío retrasado de antes del último reinicio no recibe órdenes:
      // esa sesión del ESP32 ya no existe y nunca las aplicaría.
      if (sesion === 'anterior') return [];
      // Sin arranque_id no hay sesión a la que entregar. Así llegan los
      // reenvíos del búfer sin red y los envíos al destino espejo, que no
      // leen la respuesta: entregarles marcaría la orden "enviada" sin que
      // el ESP32 la reciba, y el ciclo normal ya no la repetiría (solo
      // reentrega a la misma sesión). Todo firmware que aplica órdenes manda
      // arranque_id en su envío normal. Las confirmaciones de arriba sí se
      // procesan igual.
      if (!dto.arranque_id) return [];
      return await this.ordenes.entregarPendientes(
        dispositivoId,
        dto.arranque_id,
      );
    } catch (error: unknown) {
      this.logger.error(
        JSON.stringify({
          evento: 'iot.ordenes.fallida',
          dispositivo_id: dispositivoId,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return [];
    }
  }

  private respuestaDuplicada(anterior: {
    clave_idempotencia: string;
    cantidad_registrada: number;
    codigos_ignorados: string[];
  }) {
    return {
      id_lote: anterior.clave_idempotencia,
      duplicada: true,
      registradas: anterior.cantidad_registrada,
      ignoradas: anterior.codigos_ignorados,
    };
  }

  private operacionHeartbeat(dispositivoId: number, ip?: string) {
    return this.prisma.dispositivo.update({
      where: { id: dispositivoId },
      data: {
        estado: 'online',
        ultima_conexion: new Date(),
        ip_local: ip,
      },
    });
  }

  private async actualizarHeartbeat(dispositivoId: number, ip?: string) {
    await this.operacionHeartbeat(dispositivoId, ip);
  }

  private esConflictoUnico(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    );
  }
}
