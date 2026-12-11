import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { distanceM, type Point } from '../../common/util/geo';
import { ZoneEntity } from '../../core';
import { successRes } from '../../infrastructure/response';
import type { CreateZoneDto, UpdateZoneDto } from './zone.dto';

@Injectable()
export class ZoneService {
  constructor(
    @InjectRepository(ZoneEntity)
    private readonly zoneRepo: Repository<ZoneEntity>,
  ) {}

  // Ilovada xaritada ko'rsatish uchun
  async active() {
    return successRes(
      await this.zoneRepo.find({
        where: { is_active: true },
        order: { name: 'ASC', id: 'ASC' },
      }),
    );
  }

  // Shu joyda mashinani qoldirish mumkinmi.
  // Faol hudud umuman yo'q bo'lsa - hamma joyda mumkin.
  async canPark(point: Point): Promise<boolean> {
    const zones = await this.zoneRepo.findBy({ is_active: true });
    if (!zones.length) return true;
    return zones.some((z) => distanceM(point, z) <= z.radius_m);
  }

  // ---- Admin ----

  async findAll() {
    return successRes(
      await this.zoneRepo.find({ order: { name: 'ASC', id: 'ASC' } }),
    );
  }

  async create(dto: CreateZoneDto) {
    return successRes(await this.zoneRepo.save(this.zoneRepo.create(dto)), 201);
  }

  async update(id: string, dto: UpdateZoneDto) {
    await this.mustExist(id);
    if (Object.keys(dto).length) await this.zoneRepo.update(id, dto);
    return successRes(await this.mustExist(id));
  }

  async remove(id: string) {
    await this.mustExist(id);
    await this.zoneRepo.delete(id);
    return successRes({});
  }

  private async mustExist(id: string) {
    const zone = await this.zoneRepo.findOneBy({ id });
    if (!zone) throw new NotFoundException('Hudud topilmadi');
    return zone;
  }
}
