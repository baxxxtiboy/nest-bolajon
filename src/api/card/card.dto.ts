import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { CardPaymentStatus, CardProvider } from '../../common/enum';
import { config } from '../../config';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';

const digits = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s-]/g, '') : value;

// "05/28", "0528" -> "0528"
const expire = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/[\s/]/g, '') : value;

export class AddCardDto {
  @ApiProperty({ enum: CardProvider })
  @IsEnum(CardProvider)
  provider: CardProvider;

  // Payme va Click: karta raqami shu yerda. Uzum: o'z sahifasida kiritiladi.
  @ApiPropertyOptional({ example: '8600 1234 5678 9012' })
  @ValidateIf((o: AddCardDto) => o.provider !== CardProvider.UZUM)
  @Transform(digits)
  @Matches(/^\d{16}$/, { message: "Karta raqami 16 ta raqam bo'lsin" })
  number?: string;

  @ApiPropertyOptional({ example: '05/28' })
  @ValidateIf((o: AddCardDto) => o.provider !== CardProvider.UZUM)
  @Transform(expire)
  @Matches(/^(0[1-9]|1[0-2])\d{2}$/, {
    message: "Amal qilish muddati OO/YY ko'rinishida bo'lsin",
  })
  expire?: string;
}

// Kod uzunligini bank belgilaydi (odatda 5 yoki 6 xona)
export class VerifyCardDto {
  @ApiProperty({ example: '12345' })
  @Transform(digits)
  @Matches(/^\d{4,8}$/, { message: 'SMS kod faqat raqamlardan iborat' })
  code: string;
}

export class CardTopUpDto {
  @ApiProperty({ example: 50_000 })
  @IsInt()
  @Min(1_000)
  @Max(config.payment.maxTopUp)
  amount: number;
}

export class CardPaymentFilterDto extends QueryPaginationDto {
  @ApiPropertyOptional({ enum: CardPaymentStatus })
  @IsOptional()
  @IsIn(Object.values(CardPaymentStatus))
  status?: CardPaymentStatus;
}
