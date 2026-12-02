import { Module } from '@nestjs/common';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { JobsModule } from '../../common/jobs/jobs.module';
import { AlertasController } from './alertas.controller';
import { AlertasService } from './alertas.service';
import { AlertasSensoresSinDatosJob } from './sensores-sin-datos.job';

@Module({
  imports: [NotificacionesModule, JobsModule],
  controllers: [AlertasController],
  providers: [AlertasService, AlertasSensoresSinDatosJob],
  exports: [AlertasService],
})
export class AlertasModule {}
