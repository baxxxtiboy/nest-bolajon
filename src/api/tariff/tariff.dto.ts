import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from 'class-validator';

export class CreateTariffDto {
  @ApiProperty({ example: '10 daqiqa' })
  @IsString()
  @Length(2, 60)
  name: string;

  @ApiProperty({ example: 10, description: 'Daqiqa (1-120)' })
  @IsInt()
  @Min(1)
  @Max(120)
  minutes: number;

  @ApiProperty({ example: 25_000, description: 'Narx (so`m)' })
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  price: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateTariffDto extends PartialType(CreateTariffDto) {}
