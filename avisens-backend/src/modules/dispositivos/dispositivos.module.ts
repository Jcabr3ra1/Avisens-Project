import { Module } from '@nestjs/common';
import { DispositivosController } from './dispositivos.controller';
import { DispositivosService } from './dispositivos.service';
import { DiagnosticoDispositivosJob } from './diagnostico-dispositivos.job';

@Module({
  controllers: [DispositivosController],
  providers: [DispositivosService, DiagnosticoDispositivosJob],
})
export class DispositivosModule {}
