import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser, Public, Roles } from '../../common/decorator';
import { UserRole } from '../../common/enum';
import type { IPayload } from '../../common/interface';
import { CreateReviewDto, HideReviewDto, ReviewQueryDto } from './review.dto';
import { ReviewService } from './review.service';

// Sharhlar ro'yxati saytda hammaga ko'rinadi (kirish shart emas)
@Controller('reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Public()
  @Get()
  list(@Query() q: ReviewQueryDto) {
    return this.reviewService.publicList(q);
  }
}

// Sayr tugagach baho berish: POST /rides/:id/review
@Controller('rides')
export class RideReviewController {
  constructor(private readonly reviewService: ReviewService) {}

  @Post(':id/review')
  create(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReviewDto,
  ) {
    return this.reviewService.create(user, id, dto);
  }
}

@Controller('admin/reviews')
@Roles(UserRole.ADMIN)
export class ReviewAdminController {
  constructor(private readonly reviewService: ReviewService) {}

  @Get()
  list(@Query() q: ReviewQueryDto) {
    return this.reviewService.adminList(q);
  }

  @Patch(':id')
  hide(@Param('id', ParseUUIDPipe) id: string, @Body() dto: HideReviewDto) {
    return this.reviewService.setHidden(id, dto.is_hidden);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.reviewService.remove(id);
  }
}
