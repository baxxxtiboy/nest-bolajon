import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsStrongPassword,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export class UpdateMeDto {
  @ApiPropertyOptional({ example: 'Ali Valiyev' })
  @IsOptional()
  @IsString()
  @Length(2, 80)
  full_name?: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+?\d{9,15}$/, { message: "Telefon raqam noto'g'ri" })
  phone?: string;
}

export class ChangePasswordDto {
  @ApiProperty({ example: 'Parol123!' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  old_password: string;

  @ApiProperty({ example: 'YangiParol1!' })
  @MaxLength(64)
  @IsStrongPassword(
    {},
    {
      message: 'Parol kuchsiz: kamida 8 belgi, katta-kichik harf, raqam, belgi',
    },
  )
  new_password: string;
}
