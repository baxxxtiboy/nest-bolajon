import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { Public, Roles } from '../../common/decorator';
import { UserRole } from '../../common/enum';
import { CreateZoneDto, UpdateZoneDto } from './zone.dto';
import { ZoneService } from './zone.service';

// Parkovka hududlari (xaritada ko'rsatiladi, kirish shart emas)
@Public()
@Controller('zones')
export class ZoneController {
  constructor(private readonly zoneService: ZoneService) {}

  @Get()
  active() {
    return this.zoneService.active();
  }
}

@Controller('admin/zones')
@Roles(UserRole.ADMIN)
export class ZoneAdminController {
  constructor(private readonly zoneService: ZoneService) {}

  @Get()
  findAll() {
    return this.zoneService.findAll();
  }

  @Post()
  create(@Body() dto: CreateZoneDto) {
    return this.zoneService.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateZoneDto) {
    return this.zoneService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.zoneService.remove(id);
  }
}
