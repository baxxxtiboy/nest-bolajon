import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ZoneEntity } from '../../core';
import { ZoneAdminController, ZoneController } from './zone.controller';
import { ZoneService } from './zone.service';

@Module({
  imports: [TypeOrmModule.forFeature([ZoneEntity])],
  controllers: [ZoneController, ZoneAdminController],
  providers: [ZoneService],
  exports: [ZoneService],
})
export class ZoneModule {}
