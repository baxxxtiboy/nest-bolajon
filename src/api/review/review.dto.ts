import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Max,
  Min,
} from 'class-validator';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';

export class CreateReviewDto {
  @ApiProperty({ example: 5, description: 'Baho: 1 dan 5 gacha' })
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @ApiPropertyOptional({ example: 'Bolam juda xursand bo‘ldi!' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(500)
  comment?: string;
}

export class HideReviewDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  is_hidden: boolean;
}

export class ReviewQueryDto extends QueryPaginationDto {}
