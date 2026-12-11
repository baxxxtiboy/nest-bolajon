import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CardEntity, CardPaymentEntity, UserEntity } from '../../core';
import { WalletModule } from '../wallet/wallet.module';
import { CardAdminController, CardController } from './card.controller';
import { CardService } from './card.service';
import { ClickGateway, PaymeGateway, UzumGateway } from './gateways';

// Karta ulash (Payme, Click, Uzum) va kartadan hamyonni to'ldirish
@Module({
  imports: [
    TypeOrmModule.forFeature([CardEntity, CardPaymentEntity, UserEntity]),
    WalletModule,
  ],
  controllers: [CardController, CardAdminController],
  providers: [CardService, PaymeGateway, ClickGateway, UzumGateway],
  exports: [CardService],
})
export class CardModule {}
