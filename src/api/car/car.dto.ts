import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsEnum,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import { PointDto } from '../../common/dto/point.dto';
import { CarStatus } from '../../common/enum';
import { config } from '../../config';

export const upperCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export const CODE_RE = /^[A-Z0-9-]{2,20}$/;

export class NearbyDto extends PointDto {
  @ApiPropertyOptional({ example: 1000, description: 'Radius (metr)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(50)
  @Max(config.ride.maxSearchRadius)
  radius: number = 1000;
}

export class CreateCarDto extends PointDto {
  @ApiProperty({ example: 'BM-0001', description: 'Mashinadagi QR kod' })
  @Transform(upperCase)
  @Matches(CODE_RE, { message: 'Kod: 2-20 belgi, lotin harf, raqam yoki -' })
  code: string;

  @ApiPropertyOptional({ example: 'Jip 12V' })
  @IsOptional()
  @IsString()
  @Length(1, 60)
  model?: string;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  battery?: number;
}

// Admin holatni faqat shu qiymatlarga o'zgartira oladi.
// "reserved" va "in_ride" ni faqat tizim qo'yadi.
export const ADMIN_STATUSES = [
  CarStatus.AVAILABLE,
  CarStatus.MAINTENANCE,
  CarStatus.OFFLINE,
];

export class UpdateCarDto extends PartialType(CreateCarDto) {
  @ApiPropertyOptional({ enum: ADMIN_STATUSES })
  @IsOptional()
  @IsIn(ADMIN_STATUSES, {
    message: 'Holat: available, maintenance yoki offline',
  })
  status?: CarStatus;
}

export class CarFilterDto extends QueryPaginationDto {
  @ApiPropertyOptional({ enum: CarStatus })
  @IsOptional()
  @IsEnum(CarStatus)
  status?: CarStatus;

  @ApiPropertyOptional({ example: 'BM-00' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  search?: string;

  @ApiPropertyOptional({ example: 20, description: 'Batareya shundan past' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  battery_below?: number;
}

// Mashina qurilmasidan keladigan signal (GPS moduli bo'lmasa lat/lng shart emas)
export class TelemetryDto {
  @ApiPropertyOptional({ example: 41.3111 })
  @IsOptional()
  @IsLatitude()
  lat?: number;

  @ApiPropertyOptional({ example: 69.2797 })
  @IsOptional()
  @IsLongitude()
  lng?: number;

  @ApiProperty({ example: 'BM-0001' })
  @Transform(upperCase)
  @Matches(CODE_RE)
  code: string;

  @ApiProperty({ example: 87 })
  @IsInt()
  @Min(0)
  @Max(100)
  battery: number;
}
