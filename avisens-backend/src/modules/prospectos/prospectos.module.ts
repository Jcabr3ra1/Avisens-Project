import { AuditoriaModule } from '../auditoria/auditoria.module';
import { ProspectosAccesoGuard } from './prospectos-acceso.guard';
import { Module } from '@nestjs/common';
import { UsuariosModule } from '../usuarios/usuarios.module';
import { ProspectosController } from './prospectos.controller';
import { ProspectosService } from './prospectos.service';

@Module({
  imports: [UsuariosModule, AuditoriaModule],
  controllers: [ProspectosController],
  providers: [ProspectosService, ProspectosAccesoGuard],
})
export class ProspectosModule {}
