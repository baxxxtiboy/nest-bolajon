import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ReviewEntity, RideEntity } from '../../core';
import {
  ReviewAdminController,
  ReviewController,
  RideReviewController,
} from './review.controller';
import { ReviewService } from './review.service';

@Module({
  imports: [TypeOrmModule.forFeature([ReviewEntity, RideEntity])],
  controllers: [ReviewController, RideReviewController, ReviewAdminController],
  providers: [ReviewService],
})
export class ReviewModule {}
