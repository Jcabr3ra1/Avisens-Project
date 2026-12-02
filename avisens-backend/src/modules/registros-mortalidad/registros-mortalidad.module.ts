import { Module } from '@nestjs/common';
import { AlertasModule } from '../alertas/alertas.module';
import { RegistrosMortalidadController } from './registros-mortalidad.controller';
import { RegistrosMortalidadService } from './registros-mortalidad.service';

@Module({
  imports: [AlertasModule],
  controllers: [RegistrosMortalidadController],
  providers: [RegistrosMortalidadService],
})
export class RegistrosMortalidadModule {}
