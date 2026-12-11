import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, Public, Roles } from '../../common/decorator';
import { UserRole } from '../../common/enum';
import type { IPayload } from '../../common/interface';
import {
  AddCardDto,
  CardPaymentFilterDto,
  CardTopUpDto,
  VerifyCardDto,
} from './card.dto';
import { CardService } from './card.service';

@Controller('cards')
export class CardController {
  constructor(private readonly cards: CardService) {}

  @Get()
  list(@CurrentUser() user: IPayload) {
    return this.cards.list(user.id);
  }

  // Har urinishda bankdan SMS ketadi: minutiga 3 marta
  @Post()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  add(@CurrentUser() user: IPayload, @Body() dto: AddCardDto) {
    return this.cards.add(user.id, dto);
  }

  @Post(':id/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  verify(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifyCardDto,
  ) {
    return this.cards.verify(user.id, id, dto.code);
  }

  @Post(':id/resend')
  @HttpCode(200)
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  resend(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.resend(user.id, id);
  }

  // Uzum sahifasidan qaytgach karta holatini yangilash
  @Post(':id/refresh')
  @HttpCode(200)
  refresh(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.refresh(user.id, id);
  }

  @Delete(':id')
  remove(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.remove(user.id, id);
  }

  @Post(':id/topup')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  topUp(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CardTopUpDto,
  ) {
    return this.cards.topUp(user.id, id, dto.amount);
  }

  @Get('payments/:id')
  payment(
    @CurrentUser() user: IPayload,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.payment(user.id, id);
  }

  // Uzum serveri chaqiradi (kirishsiz). Tanaga ishonilmaydi.
  @Public()
  @Post('uzum/callback')
  @HttpCode(200)
  uzumCallback(@Body() body: unknown) {
    return this.cards.uzumCallback(body);
  }
}

@Controller('admin/card-payments')
@Roles(UserRole.ADMIN)
export class CardAdminController {
  constructor(private readonly cards: CardService) {}

  @Get()
  list(@Query() query: CardPaymentFilterDto) {
    return this.cards.adminPayments(query);
  }

  @Post(':id/recheck')
  @HttpCode(200)
  recheck(@Param('id', ParseUUIDPipe) id: string) {
    return this.cards.adminRecheck(id);
  }
}
