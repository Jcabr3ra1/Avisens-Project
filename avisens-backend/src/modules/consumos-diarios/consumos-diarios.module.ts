import { Module } from '@nestjs/common';
import { AlertasModule } from '../alertas/alertas.module';
import { ConsumosDiariosController } from './consumos-diarios.controller';
import { ConsumosDiariosService } from './consumos-diarios.service';

@Module({
  imports: [AlertasModule],
  controllers: [ConsumosDiariosController],
  providers: [ConsumosDiariosService],
})
export class ConsumosDiariosModule {}
