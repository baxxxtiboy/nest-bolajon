import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CarEntity, RideEntity } from '../../core';
import { CarModule } from '../car/car.module';
import { TariffModule } from '../tariff/tariff.module';
import { WalletModule } from '../wallet/wallet.module';
import {
  IotController,
  RideAdminController,
  RideController,
} from './ride.controller';
import { RideService } from './ride.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([RideEntity, CarEntity]),
    CarModule,
    TariffModule,
    WalletModule,
  ],
  controllers: [RideController, RideAdminController, IotController],
  providers: [RideService],
  exports: [RideService],
})
export class RideModule {}
