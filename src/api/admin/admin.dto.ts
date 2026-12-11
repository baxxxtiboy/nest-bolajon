import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import { UserRole } from '../../common/enum';
import { RegisterDto } from '../auth/auth.dto';

// Admin yaratishi mumkin bo'lgan rollar (bosh adminni yaratib bo'lmaydi)
const CREATABLE = [UserRole.USER, UserRole.ADMIN];

export class AdminCreateUserDto extends RegisterDto {
  @ApiProperty({ enum: CREATABLE, example: UserRole.USER })
  @IsIn(CREATABLE)
  role: UserRole;
}

export class AdminUpdateUserDto {
  @ApiPropertyOptional({ enum: CREATABLE })
  @IsOptional()
  @IsIn(CREATABLE)
  role?: UserRole;

  // false - bloklash, true - blokdan chiqarish
  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;
}

export class UserFilterDto extends QueryPaginationDto {
  @ApiPropertyOptional({ example: 'ali', description: 'Ism yoki email' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ enum: UserRole })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;
}
