import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsLatitude, IsLongitude } from 'class-validator';

// Foydalanuvchi yoki mashina joylashuvi (GPS)
export class PointDto {
  @ApiProperty({ example: 41.3111 })
  @Type(() => Number)
  @IsLatitude({ message: "Kenglik (lat) noto'g'ri" })
  lat: number;

  @ApiProperty({ example: 69.2797 })
  @Type(() => Number)
  @IsLongitude({ message: "Uzunlik (lng) noto'g'ri" })
  lng: number;
}
