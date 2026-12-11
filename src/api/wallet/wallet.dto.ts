import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  NotEquals,
} from 'class-validator';
import { config } from '../../config';

export class TopUpDto {
  @ApiProperty({ example: 50_000 })
  @IsInt()
  @Min(1_000)
  @Max(config.payment.maxTopUp)
  amount: number;
}

export class RedeemPromoDto {
  @ApiProperty({ example: 'RUSH2026' })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @Matches(/^[A-Z0-9_-]{3,30}$/, { message: "Promokod noto'g'ri" })
  code: string;
}

// Admin: + bonus, - yechish
export class AdjustBalanceDto {
  @ApiProperty({ example: 10_000, description: 'Manfiy bo`lsa yechiladi' })
  @IsInt()
  @NotEquals(0)
  @Min(-10_000_000)
  @Max(10_000_000)
  amount: number;

  @ApiProperty({ example: 'Nosoz mashina uchun qaytarildi' })
  @IsString()
  @IsNotEmpty()
  @Length(2, 200)
  note: string;
}
