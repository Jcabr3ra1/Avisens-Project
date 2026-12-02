import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { JobCoordinatorService } from '../../common/jobs/job-coordinator.service';
import { AlertasService } from './alertas.service';

// Un sensor activo sin medición nueva durante este tiempo se considera caído.
// El firmware envía cada 5 s (esp32dev) o cada 15 s (integracion): 45 s son
// tres envíos perdidos como mínimo.
export const SEGUNDOS_SIN_DATOS = 45;

@Injectable()
export class AlertasSensoresSinDatosJob {
  constructor(
    private alertas: AlertasService,
    private jobs: JobCoordinatorService,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS)
  async revisar() {
    const ventana = new Date(
      Math.floor(Date.now() / 30_000) * 30_000,
    ).toISOString();
    await this.jobs.ejecutar(
      'alertas-sensores-sin-datos',
      ventana,
      async () => {
        await this.alertas.revisarSensoresSinDatos(SEGUNDOS_SIN_DATOS);
      },
      25 * 1000,
    );
  }
}
