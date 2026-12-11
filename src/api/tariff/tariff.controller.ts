import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Public, Roles } from '../../common/decorator';
import { UserRole } from '../../common/enum';
import { successRes } from '../../infrastructure/response';
import { CreateTariffDto, UpdateTariffDto } from './tariff.dto';
import { TariffService } from './tariff.service';

// Vaqt paketlari (ilovada ko'rsatiladi, kirish shart emas)
@Public()
@Controller('tariff')
export class TariffController {
  constructor(private readonly tariffService: TariffService) {}

  @Get()
  async current() {
    return successRes(await this.tariffService.active());
  }
}

@Controller('admin/tariffs')
@Roles(UserRole.ADMIN)
export class TariffAdminController {
  constructor(private readonly tariffService: TariffService) {}

  @Get()
  findAll() {
    return this.tariffService.findAll();
  }

  @Post()
  create(@Body() dto: CreateTariffDto) {
    return this.tariffService.create(dto);
  }

  // Yopish/ochish: { is_active: false }
  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTariffDto) {
    return this.tariffService.update(id, dto);
  }
}
