import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthGuard } from '../common/guard/auth.guard';
import { RolesGuard } from '../common/guard/roles.guard';
import { config } from '../config';
import { databaseOptions } from '../config/database';
import { LibModule } from '../infrastructure/lib/lib.module';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { KeepAliveService } from './keep-alive.service';
import { CardModule } from './card/card.module';
import { ReviewModule } from './review/review.module';
import { RideModule } from './ride/ride.module';
import { DriveModule } from './drive/drive.module';
import { CarModule } from './car/car.module';
import { TariffModule } from './tariff/tariff.module';
import { UserModule } from './user/user.module';
import { WalletModule } from './wallet/wallet.module';
import { ZoneModule } from './zone/zone.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(databaseOptions),
    // Bitta IP dan minutiga 100 ta so'rov (testda o'chiq)
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 100 }],
      skipIf: () => config.isTest,
    }),
    LibModule,
    AuthModule,
    UserModule,
    TariffModule,
    ZoneModule,
    CarModule,
    WalletModule,
    CardModule,
    RideModule,
    DriveModule,
    ReviewModule,
    AdminModule,
  ],
  // Tartib muhim: avval limit, keyin token (JWT), keyin rol
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // Render uxlamasligi uchun har 5 daqiqada o'ziga GET
    KeepAliveService,
  ],
})
export class AppModule {}
