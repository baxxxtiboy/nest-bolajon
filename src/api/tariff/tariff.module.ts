import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TariffEntity } from '../../core';
import { TariffAdminController, TariffController } from './tariff.controller';
import { TariffService } from './tariff.service';

@Module({
  imports: [TypeOrmModule.forFeature([TariffEntity])],
  controllers: [TariffController, TariffAdminController],
  providers: [TariffService],
  exports: [TariffService],
})
export class TariffModule {}
