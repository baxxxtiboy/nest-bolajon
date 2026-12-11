import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  PromoCodeEntity,
  PromoUseEntity,
  TransactionEntity,
  UserEntity,
} from '../../core';
import { PromoAdminController } from '../promo/promo.controller';
import { PromoService } from '../promo/promo.service';
import { WalletController } from './wallet.controller';
import { WalletService } from './wallet.service';

// Hamyon va promokodlar bitta modulda (promokod = hamyonga bonus)
@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserEntity,
      TransactionEntity,
      PromoCodeEntity,
      PromoUseEntity,
    ]),
  ],
  controllers: [WalletController, PromoAdminController],
  providers: [WalletService, PromoService],
  exports: [WalletService],
})
export class WalletModule {}
