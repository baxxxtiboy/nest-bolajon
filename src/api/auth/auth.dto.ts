import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsStrongPassword,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';

export const lowerCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @ApiProperty({ example: 'ali@mail.uz' })
  @Transform(lowerCase)
  @IsEmail({}, { message: "Email noto'g'ri" })
  @MaxLength(120)
  email: string;

  @ApiProperty({ example: 'Ali Valiyev' })
  @IsString()
  @Length(2, 80)
  full_name: string;

  @ApiPropertyOptional({ example: '+998901234567' })
  @IsOptional()
  @Matches(/^\+?\d{9,15}$/, { message: "Telefon raqam noto'g'ri" })
  phone?: string;

  // Kamida 8 belgi: katta harf, kichik harf, raqam va belgi
  @ApiProperty({ example: 'Parol123!' })
  @MaxLength(64)
  @IsStrongPassword(
    {},
    {
      message: 'Parol kuchsiz: kamida 8 belgi, katta-kichik harf, raqam, belgi',
    },
  )
  password: string;
}

export class SignInDto {
  @ApiProperty({ example: 'ali@mail.uz' })
  @Transform(lowerCase)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  email: string;

  @ApiProperty({ example: 'Parol123!' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  password: string;
}
