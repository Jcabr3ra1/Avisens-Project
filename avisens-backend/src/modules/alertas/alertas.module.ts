import { Module } from '@nestjs/common';
import { AuditoriaModule } from '../auditoria/auditoria.module';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { JobsModule } from '../../common/jobs/jobs.module';
import { AlertasController } from './alertas.controller';
import { AlertasService } from './alertas.service';
import { AlertasEscalamientoService } from './alertas-escalamiento.service';
import { AlertasEscalamientoJob } from './alertas-escalamiento.job';
import { AlertasSensoresSinDatosJob } from './sensores-sin-datos.job';

@Module({
  imports: [AuditoriaModule, NotificacionesModule, JobsModule],
  controllers: [AlertasController],
  providers: [
    AlertasService,
    AlertasEscalamientoService,
    AlertasEscalamientoJob,
    AlertasSensoresSinDatosJob,
  ],
  exports: [AlertasService, AlertasEscalamientoService],
})
export class AlertasModule {}
