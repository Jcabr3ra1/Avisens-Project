import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/pagination/pagination-query.dto';
import { EstadoProspecto } from '@prisma/client';
export class ListarProspectosDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Primer día de inicio, inclusive (Colombia)',
    example: '2026-11-01',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  fecha_desde?: string;

  @ApiPropertyOptional({
    description: 'Último día de inicio, inclusive (Colombia)',
    example: '2026-11-30',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  fecha_hasta?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 12 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt()
  @Min(0)
  @Max(12)
  puntaje_min?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 12 })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt()
  @Min(0)
  @Max(12)
  puntaje_max?: number;

  @ApiPropertyOptional({
    example: 'caliente',
    description: 'Filtra por clasificacion: caliente | tibio | frio',
  })
  @IsString()
  @IsIn(['caliente', 'tibio', 'frio', 'sin_consentimiento'])
  @IsOptional()
  clasificacion?: string;

  @ApiPropertyOptional({
    example: EstadoProspecto.calificado,
    enum: EstadoProspecto,
    description: 'Filtra por estado del prospecto',
  })
  @IsEnum(EstadoProspecto)
  @IsOptional()
  estado?: EstadoProspecto;

  @ApiPropertyOptional({
    description: 'Incluye todos los estados comerciales, también los que se omiten por defecto',
  })
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  @IsOptional()
  incluir_todos_estados?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Solo los que todavia no tienen asesor asignado',
  })
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  @IsOptional()
  sin_asignar?: boolean;
}
