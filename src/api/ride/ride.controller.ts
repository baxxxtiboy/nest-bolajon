import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { timingSafeEqual } from 'node:crypto';
import { CurrentUser, Public, Roles } from '../../common/decorator';
import { UserRole } from '../../common/enum';
import type { IPayload } from '../../common/interface';
import { config } from '../../config';
import { successRes } from '../../infrastructure/response';
import { TelemetryDto } from '../car/car.dto';
import { CarService } from '../car/car.service';
import {
  ExtendRideDto,
  ForceFinishDto,
  RideFilterDto,
  StartRideDto,
} from './ride.dto';
import { RideService } from './ride.service';

@Controller('rides')
export class RideController {
  constructor(private readonly rideService: RideService) {}

  // QR skanerlab paket tanlanganda: pul yechiladi, mashina yoqiladi
  @Post()
  start(@CurrentUser() user: IPayload, @Body() dto: StartRideDto) {
    return this.rideService.start(user.id, dto);
  }

  @Get('current')
  current(@CurrentUser() user: IPayload) {
    return this.rideService.current(user.id);
  }

  // Sayrlar tarixi
  @Get()
  history(@CurrentUser() user: IPayload, @Query() query: RideFilterDto) {
    return this.rideService.history(user.id, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rideService.findOne(user, id);
  }

  // Vaqt qo'shish
  @Post(':id/extend')
  @HttpCode(200)
  extend(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExtendRideDto,
  ) {
    return this.rideService.extend(user.id, id, dto);
  }

  // Motorni to'xtatish (xavfsizlik tugmasi)
  @Post(':id/pause')
  @HttpCode(200)
  pause(@CurrentUser() user: IPayload, @Param('id', ParseUUIDPipe) id: string) {
    return this.rideService.pause(user.id, id);
  }

  @Post(':id/resume')
  @HttpCode(200)
  resume(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rideService.resume(user.id, id);
  }

  // Vaqtidan oldin tugatish
  @Post(':id/finish')
  @HttpCode(200)
  finish(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rideService.finish(user.id, id);
  }
}

@Controller('admin/rides')
@Roles(UserRole.ADMIN)
export class RideAdminController {
  constructor(private readonly rideService: RideService) {}

  @Get()
  findAll(@Query() query: RideFilterDto) {
    return this.rideService.findAll(query);
  }

  @Patch(':id/finish')
  forceFinish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ForceFinishDto,
  ) {
    return this.rideService.forceFinish(id, dto.note);
  }
}

const deviceKey = Buffer.from(config.iot.deviceKey);

// Mashinadagi qurilma (ESP32 + rele) har 3 soniyada batareya/joylashuv
// yuboradi va javobda buyruq oladi: { on, seconds_left }.
// JWT emas, "X-Device-Key" headeri bilan kiradi.
@Public()
@SkipThrottle()
@Controller('iot')
export class IotController {
  constructor(
    private readonly carService: CarService,
    private readonly rideService: RideService,
  ) {}

  @Post('telemetry')
  @HttpCode(200)
  async telemetry(
    @Headers('x-device-key') key: string | undefined,
    @Body() dto: TelemetryDto,
  ) {
    const given = Buffer.from(key ?? '');
    const ok =
      given.length === deviceKey.length && timingSafeEqual(given, deviceKey);
    if (!ok) throw new UnauthorizedException('Qurilma kaliti noto`g`ri');
    const car = await this.carService.telemetry(dto);
    return successRes(await this.rideService.deviceCommand(car.id));
  }
}
