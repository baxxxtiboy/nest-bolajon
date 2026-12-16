import { Module } from '@nestjs/common';
import { CarModule } from '../car/car.module';
import { RideModule } from '../ride/ride.module';
import { DriveService } from './drive.service';

// Mashinani telefondan haydash (pult), WebSocket
@Module({
  imports: [CarModule, RideModule],
  providers: [DriveService],
})
export class DriveModule {}
