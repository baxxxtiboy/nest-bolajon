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
import { PointDto } from '../../common/dto/point.dto';

export class CreateZoneDto extends PointDto {
  @ApiProperty({ example: 'Amir Temur xiyoboni' })
  @IsString()
  @Length(2, 80)
  name: string;

  @ApiProperty({ example: 150, description: 'Radius (metr)' })
  @IsInt()
  @Min(10)
  @Max(20_000)
  radius_m: number;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdateZoneDto extends PartialType(CreateZoneDto) {}
