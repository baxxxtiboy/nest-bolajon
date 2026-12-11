import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import { PointDto } from '../../common/dto/point.dto';
import { RideStatus } from '../../common/enum';
import { CODE_RE, upperCase } from '../car/car.dto';

// QR skanerlab "Yoqish": mashina kodi + paket + ota-ona joylashuvi
export class StartRideDto extends PointDto {
  @ApiProperty({ example: 'BM-0001' })
  @Transform(upperCase)
  @Matches(CODE_RE, { message: "Mashina kodi noto'g'ri" })
  code: string;

  @ApiProperty({ description: 'Vaqt paketi (GET /tariff)' })
  @IsUUID('all', { message: 'Paketni tanlang' })
  tariff_id: string;
}

export class ExtendRideDto {
  @ApiProperty({ description: 'Qo`shiladigan paket' })
  @IsUUID('all', { message: 'Paketni tanlang' })
  tariff_id: string;
}

export class RideFilterDto extends QueryPaginationDto {
  @ApiPropertyOptional({ enum: RideStatus })
  @IsOptional()
  @IsEnum(RideStatus)
  status?: RideStatus;

  @ApiPropertyOptional({ example: 'ali', description: 'Mijoz ismi/email' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ForceFinishDto {
  @ApiProperty({ example: 'Bola yig`ladi, ota-ona so`radi' })
  @IsString()
  @IsNotEmpty()
  @Length(2, 200)
  note: string;
}
