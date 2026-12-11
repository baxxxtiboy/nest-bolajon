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
import { CreateCarDto, NearbyDto, CarFilterDto, UpdateCarDto } from './car.dto';
import { CarService } from './car.service';

@Controller('cars')
export class CarController {
  constructor(private readonly carService: CarService) {}

  // Xaritadagi yaqin bo'sh mashinalar (kirish shart emas)
  @Public()
  @Get('nearby')
  nearby(@Query() query: NearbyDto) {
    return this.carService.nearby(query);
  }

  // Mening bronim
  @Get('reserved')
  myReservation(@CurrentUser() user: IPayload) {
    return this.carService.myReservation(user.id);
  }

  // QR skanerlanganda
  @Public()
  @Get(':code')
  info(@Param('code') code: string) {
    return this.carService.info(code);
  }

  @Post(':code/reserve')
  reserve(@CurrentUser() user: IPayload, @Param('code') code: string) {
    return this.carService.reserve(user.id, code);
  }

  @Delete(':code/reserve')
  cancel(@CurrentUser() user: IPayload, @Param('code') code: string) {
    return this.carService.cancelReservation(user.id, code);
  }
}

@Controller('admin/cars')
@Roles(UserRole.ADMIN)
export class CarAdminController {
  constructor(private readonly carService: CarService) {}

  @Get()
  findAll(@Query() query: CarFilterDto) {
    return this.carService.findAll(query);
  }

  @Post()
  create(@Body() dto: CreateCarDto) {
    return this.carService.create(dto);
  }

  @Patch(':id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCarDto) {
    return this.carService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.carService.remove(id);
  }
}
