import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TariffEntity } from '../../core';
import { successRes } from '../../infrastructure/response';
import type { CreateTariffDto, UpdateTariffDto } from './tariff.dto';

const ORDER = { minutes: 'ASC', id: 'ASC' } as const;

@Injectable()
export class TariffService implements OnModuleInit {
  constructor(
    @InjectRepository(TariffEntity)
    private readonly tariffRepo: Repository<TariffEntity>,
  ) {}

  // Birinchi ishga tushganda boshlang'ich paketlar (keyin admin o'zgartiradi)
  async onModuleInit() {
    if (await this.tariffRepo.exists()) return;
    await this.tariffRepo.save([
      { name: '5 daqiqa', minutes: 5, price: 15_000 },
      { name: '10 daqiqa', minutes: 10, price: 25_000 },
      { name: '15 daqiqa', minutes: 15, price: 35_000 },
    ]);
  }

  // Ilovada ko'rsatiladigan paketlar
  async active() {
    const list = await this.tariffRepo.find({
      where: { is_active: true },
      order: ORDER,
    });
    if (!list.length) {
      throw new ServiceUnavailableException('Hozir ijara vaqtincha yopiq');
    }
    return list;
  }

  // Mijoz tanlagan paket: faol bo'lishi shart
  async pick(id: string) {
    const tariff = await this.tariffRepo.findOneBy({ id, is_active: true });
    if (!tariff) throw new BadRequestException('Paket topilmadi yoki yopilgan');
    return tariff;
  }

  // ---- Admin ----

  async findAll() {
    return successRes(await this.tariffRepo.find({ order: ORDER }));
  }

  async create(dto: CreateTariffDto) {
    const tariff = await this.tariffRepo.save({ is_active: true, ...dto });
    return successRes(tariff, 201);
  }

  // Narx o'zgarsa, boshlangan safarlar eski narxda qoladi
  async update(id: string, dto: UpdateTariffDto) {
    await this.mustExist(id);
    if (Object.keys(dto).length) await this.tariffRepo.update(id, dto);
    return successRes(await this.mustExist(id));
  }

  private async mustExist(id: string) {
    const tariff = await this.tariffRepo.findOneBy({ id });
    if (!tariff) throw new NotFoundException('Paket topilmadi');
    return tariff;
  }
}
