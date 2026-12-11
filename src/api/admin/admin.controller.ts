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
import { config } from '../../config';
import { successRes } from '../../infrastructure/response';
import { AdjustBalanceDto } from '../wallet/wallet.dto';
import { cardProviders } from '../card/gateways';
import {
  AdminCreateUserDto,
  AdminUpdateUserDto,
  UserFilterDto,
} from './admin.dto';
import { AdminService } from './admin.service';

// Ilovaga kerak bo'ladigan umumiy ma'lumot (kirish shart emas)
@Public()
@Controller('info')
export class InfoController {
  @Get()
  info() {
    const {
      minBalance,
      minBattery,
      reserveMinutes,
      maxUnlockDistance,
      maxMinutes,
    } = config.ride;
    return successRes({
      site_name: config.siteName,
      payment_demo: config.payment.demo,
      card_providers: cardProviders(),
      min_balance: minBalance,
      min_battery: minBattery,
      reserve_minutes: reserveMinutes,
      max_unlock_distance: maxUnlockDistance,
      max_ride_minutes: maxMinutes,
    });
  }
}

// Admin panel API. Hamma yo'llar faqat admin va bosh admin uchun.
// (mashinalar: /admin/cars, safarlar: /admin/rides, tariflar: /admin/tariffs,
//  hududlar: /admin/zones, promokodlar: /admin/promos)
@Controller('admin')
@Roles(UserRole.ADMIN)
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('stats')
  stats() {
    return this.adminService.stats();
  }

  // ---- Akkauntlar ----

  @Get('users')
  users(@Query() query: UserFilterDto) {
    return this.adminService.findUsers(query);
  }

  @Post('users')
  createUser(@CurrentUser() me: IPayload, @Body() dto: AdminCreateUserDto) {
    return this.adminService.createUser(me, dto);
  }

  @Patch('users/:id')
  updateUser(
    @CurrentUser() me: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdminUpdateUserDto,
  ) {
    return this.adminService.updateUser(me, id, dto);
  }

  // Bonus berish (+) yoki pulni yechish (-)
  @Post('users/:id/balance')
  adjustBalance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustBalanceDto,
  ) {
    return this.adminService.adjustBalance(id, dto.amount, dto.note);
  }

  @Delete('users/:id')
  removeUser(
    @CurrentUser() me: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.adminService.removeUser(me, id);
  }
}
