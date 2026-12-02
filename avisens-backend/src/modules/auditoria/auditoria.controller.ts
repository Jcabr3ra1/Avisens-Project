import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ROLES } from '../../common/auth/roles';
import { AuditoriaService } from './auditoria.service';
import { QueryAuditoriaDto } from './dto/query-auditoria.dto';

@ApiTags('auditoria')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(ROLES.ADMINISTRADOR)
@Controller('auditoria')
export class AuditoriaController {
  constructor(private auditoriaService: AuditoriaService) {}

  @Get()
  @ApiOperation({
    summary: 'Listar la bitacora de auditoria paginada (solo Admin)',
  })
  listar(@Query() query: QueryAuditoriaDto) {
    return this.auditoriaService.listar(query);
  }

  @Get('exportar')
  @ApiOperation({ summary: 'Exportar la bitácora filtrada como CSV (solo Admin)' })
  async exportar(@Query() query: QueryAuditoriaDto, @Res() res: Response) {
    const csv = await this.auditoriaService.exportarCsv(query);
    res.attachment('auditoria.csv').type('text/csv; charset=utf-8').send(csv);
  }

  @Post(':id/revisar')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revisar un evento de acceso denegado (solo Admin)' })
  revisar(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: Request & { user: { id: number } },
  ) {
    return this.auditoriaService.revisar(id, {
      usuario_id: req.user.id,
      ip_origen: req.ip,
      user_agent: req.headers['user-agent'],
    });
  }

  @Get('opciones')
  @ApiOperation({
    summary:
      'Acciones, entidades y usuarios presentes en la bitacora (solo Admin)',
  })
  opciones() {
    return this.auditoriaService.opciones();
  }
}
