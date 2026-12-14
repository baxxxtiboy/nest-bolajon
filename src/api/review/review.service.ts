import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RideStatus } from '../../common/enum';
import type { IPayload } from '../../common/interface';
import { ReviewEntity, RideEntity } from '../../core';
import { pageRes, skipTake, successRes } from '../../infrastructure/response';
import type { CreateReviewDto, ReviewQueryDto } from './review.dto';

// Saytda faqat ismning birinchi so'zi ko'rinadi (familiya va email yo'q)
const firstName = (full?: string | null) =>
  (full ?? '').trim().split(/\s+/)[0] || 'Ota-ona';

@Injectable()
export class ReviewService {
  constructor(
    @InjectRepository(ReviewEntity)
    private readonly reviewRepo: Repository<ReviewEntity>,
    @InjectRepository(RideEntity)
    private readonly rideRepo: Repository<RideEntity>,
  ) {}

  // Ota-ona o'z sayriga baho beradi (faqat tugagan sayr, bir marta)
  async create(user: IPayload, rideId: string, dto: CreateReviewDto) {
    const ride = await this.rideRepo.findOneBy({
      id: rideId,
      user_id: user.id,
    });
    if (!ride) throw new NotFoundException('Sayr topilmadi');
    if (ride.status !== RideStatus.FINISHED)
      throw new BadRequestException('Sayr tugagach baho berish mumkin');
    if (await this.reviewRepo.existsBy({ ride_id: ride.id }))
      throw new ConflictException('Bu sayrga baho berilgan');
    const saved = await this.reviewRepo.save(
      this.reviewRepo.create({
        rating: dto.rating,
        comment: dto.comment || null,
        user_id: user.id,
        ride_id: ride.id,
        car_id: ride.car_id,
      }),
    );
    return successRes(saved, 201);
  }

  // Saytdagi umumiy baho
  async summary() {
    const raw = await this.reviewRepo
      .createQueryBuilder('r')
      .select('COUNT(*)', 'count')
      .addSelect('AVG(r.rating)', 'avg')
      .where('r.is_hidden = :h', { h: false })
      .getRawOne<{ count: string; avg: string | null }>();
    const count = Number(raw?.count ?? 0);
    return {
      count,
      average: count ? Math.round(Number(raw?.avg) * 10) / 10 : null,
    };
  }

  // Ochiq ro'yxat: yashirilmagan sharhlar, yangilari birinchi
  async publicList(q: ReviewQueryDto) {
    const [rows, total] = await this.reviewRepo.findAndCount({
      where: { is_hidden: false },
      relations: { user: true, car: true },
      order: { created_at: 'DESC', id: 'DESC' },
      ...skipTake(q),
    });
    const data = rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      name: firstName(r.user?.full_name),
      car: r.car?.code ?? null,
    }));
    return { ...pageRes([data, total], q), summary: await this.summary() };
  }

  // ---- Admin ----

  async adminList(q: ReviewQueryDto) {
    const [rows, total] = await this.reviewRepo.findAndCount({
      relations: { user: true, car: true },
      order: { created_at: 'DESC', id: 'DESC' },
      ...skipTake(q),
    });
    const data = rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      is_hidden: r.is_hidden,
      created_at: r.created_at,
      ride_id: r.ride_id,
      user: r.user
        ? { id: r.user.id, full_name: r.user.full_name, email: r.user.email }
        : null,
      car: r.car?.code ?? null,
    }));
    return { ...pageRes([data, total], q), summary: await this.summary() };
  }

  async setHidden(id: string, is_hidden: boolean) {
    const r = await this.reviewRepo.findOneBy({ id });
    if (!r) throw new NotFoundException('Sharh topilmadi');
    r.is_hidden = is_hidden;
    return successRes(await this.reviewRepo.save(r));
  }

  async remove(id: string) {
    const res = await this.reviewRepo.delete({ id });
    if (!res.affected) throw new NotFoundException('Sharh topilmadi');
    return successRes({});
  }
}
