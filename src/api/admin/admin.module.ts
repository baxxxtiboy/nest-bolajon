import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RideEntity, UserEntity } from '../../core';
import { RideModule } from '../ride/ride.module';
import { CarModule } from '../car/car.module';
import { UserModule } from '../user/user.module';
import { WalletModule } from '../wallet/wallet.module';
import { AdminController, InfoController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity, RideEntity]),
    UserModule,
    RideModule,
    CarModule,
    WalletModule,
  ],
  controllers: [InfoController, AdminController],
  providers: [AdminService],
})
export class AdminModule {}
