import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorator';
import { QueryPaginationDto } from '../../common/dto/query-pagination.dto';
import type { IPayload } from '../../common/interface';
import { PromoService } from '../promo/promo.service';
import { RedeemPromoDto, TopUpDto } from './wallet.dto';
import { WalletService } from './wallet.service';

@Controller('wallet')
export class WalletController {
  constructor(
    private readonly walletService: WalletService,
    private readonly promoService: PromoService,
  ) {}

  // Balans va kirim-chiqim tarixi
  @Get()
  summary(@CurrentUser() user: IPayload, @Query() query: QueryPaginationDto) {
    return this.walletService.summary(user.id, query);
  }

  @Post('topup')
  topUp(@CurrentUser() user: IPayload, @Body() dto: TopUpDto) {
    return this.walletService.topUp(user.id, dto.amount);
  }

  // Kod topishga urinishlarga qarshi: minutiga 5 marta
  @Post('promo')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  redeem(@CurrentUser() user: IPayload, @Body() dto: RedeemPromoDto) {
    return this.promoService.redeem(user.id, dto.code);
  }
}
