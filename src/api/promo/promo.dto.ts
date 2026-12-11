import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
} from 'class-validator';

export class CreatePromoDto {
  @ApiProperty({ example: 'RUSH2026' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z0-9_-]{3,30}$/, {
    message: 'Kod: 3-30 belgi, lotin harf, raqam, - yoki _',
  })
  code: string;

  @ApiProperty({ example: 10_000, description: 'Bonus (so`m)' })
  @IsInt()
  @Min(100)
  @Max(1_000_000)
  amount: number;

  @ApiPropertyOptional({ example: 500, description: 'Bo`sh - cheksiz' })
  @IsOptional()
  @IsInt()
  @Min(1)
  max_uses?: number | null;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @Type(() => Date)
  @IsDate({ message: 'Sana noto`g`ri' })
  expires_at?: Date | null;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UpdatePromoDto extends PartialType(CreatePromoDto) {}
