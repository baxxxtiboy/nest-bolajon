import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RideEntity, CarEntity, UserEntity } from '../../core';
import { CarAdminController, CarController } from './car.controller';
import { CarService } from './car.service';

@Module({
  imports: [TypeOrmModule.forFeature([CarEntity, RideEntity, UserEntity])],
  controllers: [CarController, CarAdminController],
  providers: [CarService],
  exports: [CarService],
})
export class CarModule {}
