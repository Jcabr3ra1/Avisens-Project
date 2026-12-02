import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { MAX_ITEMS_INVENTARIO } from '../../sensores/registrar-inventario';

export class ItemInventarioDto {
  @ApiProperty({ example: 'temperatura' })
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  tipo: string;

  @ApiProperty({ example: 'gpio:4', description: 'GPIO de datos (HC-SR04: el pin ECHO)' })
  @IsString()
  @MinLength(1)
  @MaxLength(16)
  canal: string;

  @ApiProperty({ example: 'DHT22', description: 'DHT22, MQ-135 o HC-SR04' })
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  modelo: string;
}

export class InventarioDto {
  @ApiProperty({ type: [ItemInventarioDto], maxItems: MAX_ITEMS_INVENTARIO })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ITEMS_INVENTARIO)
  @ValidateNested({ each: true })
  @Type(() => ItemInventarioDto)
  items: ItemInventarioDto[];
}
