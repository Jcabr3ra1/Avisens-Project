import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { DispositivoAutenticado } from '../../common/guards/device-token.guard';
import { registrarInventarioDispositivo } from '../sensores/registrar-inventario';
import type { InventarioDto } from './dto/inventario.dto';

// Inventario de sensores que manda el ESP32 autenticado. El dispositivo y el
// galpón salen del token, nunca del cuerpo.
@Injectable()
export class InventarioService {
  private readonly logger = new Logger(InventarioService.name);

  constructor(private prisma: PrismaService) {}

  async registrar(
    dto: InventarioDto,
    dispositivo: DispositivoAutenticado,
    ip?: string,
  ) {
    const resultado = await registrarInventarioDispositivo(
      this.prisma,
      dispositivo,
      dto.items,
    );
    const nuevos = resultado.items
      .filter((i) => i.resultado === 'creado')
      .map((i) => i.codigo)
      .join(', ');
    this.logger.log(
      `Inventario del dispositivo ${dispositivo.id} (galpón ${dispositivo.galpon_id}, IP ${ip ?? 'desconocida'}): ` +
        `${resultado.creados} creados, ${resultado.existentes} existentes, ${resultado.rechazados} rechazados` +
        (nuevos ? ` [${nuevos}]` : ''),
    );
    return resultado;
  }
}
