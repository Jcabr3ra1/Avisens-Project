import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { JobCoordinatorService } from '../../common/jobs/job-coordinator.service';
import { AuditoriaService } from '../auditoria/auditoria.service';

/**
 * HU-18, escenario 2: un sensor que deja de reportar por más de 120 segundos
 * queda marcado como «Lectura desactualizada» en el monitoreo y genera un
 * evento de diagnóstico. Este job revisa cada minuto los dispositivos que
 * figuran en línea: si su última conexión pasó de 120 s, los deja fuera de
 * línea y registra el evento en la auditoría (una vez por caída; cuando el
 * ESP32 vuelve a enviar, la ingesta lo pone otra vez en línea).
 */
export const SEGUNDOS_SIN_REPORTE = 120;
export const ACCION_DIAGNOSTICO = 'diagnostico';

@Injectable()
export class DiagnosticoDispositivosJob {
  private readonly logger = new Logger(DiagnosticoDispositivosJob.name);

  constructor(
    private prisma: PrismaService,
    private jobs: JobCoordinatorService,
    private auditoria: AuditoriaService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async revisarDispositivos() {
    const ventana = new Date().toISOString().slice(0, 16);
    await this.jobs.ejecutar(
      'diagnostico-dispositivos',
      ventana,
      async () => {
        await this.marcarSinReporte();
      },
      55 * 1000,
    );
  }

  async marcarSinReporte(ahora = new Date()): Promise<number> {
    const limite = new Date(ahora.getTime() - SEGUNDOS_SIN_REPORTE * 1000);
    const caidos = await this.prisma.dispositivo.findMany({
      where: {
        activo: true,
        estado: 'online',
        OR: [{ ultima_conexion: null }, { ultima_conexion: { lt: limite } }],
      },
      select: {
        id: true,
        nombre: true,
        galpon_id: true,
        ultima_conexion: true,
        galpon: { select: { nombre: true } },
      },
    });

    let marcados = 0;
    for (const dispositivo of caidos) {
      // Solo se marca si sigue en línea con la misma última conexión: si el
      // ESP32 reportó mientras tanto, la ingesta ya lo actualizó y no se toca.
      const { count } = await this.prisma.dispositivo.updateMany({
        where: {
          id: dispositivo.id,
          estado: 'online',
          ultima_conexion: dispositivo.ultima_conexion,
        },
        data: { estado: 'offline' },
      });
      if (count === 0) continue;
      marcados += 1;

      const segundos = dispositivo.ultima_conexion
        ? Math.round((ahora.getTime() - dispositivo.ultima_conexion.getTime()) / 1000)
        : null;
      await this.auditoria.registrar({
        usuario_id: null,
        accion: ACCION_DIAGNOSTICO,
        entidad_afectada: 'dispositivos',
        registro_id: dispositivo.id,
        datos_despues: {
          evento: 'lectura_desactualizada',
          detalle: `El dispositivo ${dispositivo.nombre} del galpón ${dispositivo.galpon.nombre} dejó de reportar lecturas.`,
          galpon_id: dispositivo.galpon_id,
          ultima_conexion: dispositivo.ultima_conexion?.toISOString() ?? null,
          segundos_sin_reporte: segundos,
        },
      });
    }

    if (marcados > 0) {
      this.logger.warn(
        `${marcados} dispositivo(s) sin reportar por más de ${SEGUNDOS_SIN_REPORTE} s`,
      );
    }
    return marcados;
  }
}
