import { CardEntity, CardPaymentEntity } from './entity/card.entity';
import { PromoCodeEntity, PromoUseEntity } from './entity/promo.entity';
import { ReviewEntity } from './entity/review.entity';
import { RideEntity } from './entity/ride.entity';
import { CarEntity } from './entity/car.entity';
import { TariffEntity } from './entity/tariff.entity';
import { TransactionEntity } from './entity/transaction.entity';
import { UserEntity } from './entity/user.entity';
import { ZoneEntity } from './entity/zone.entity';

export {
  CardEntity,
  CardPaymentEntity,
  PromoCodeEntity,
  PromoUseEntity,
  ReviewEntity,
  RideEntity,
  CarEntity,
  TariffEntity,
  TransactionEntity,
  UserEntity,
  ZoneEntity,
};

// Yangi jadval qo'shsangiz, shu ro'yxatga ham yozing
export const entities = [
  UserEntity,
  CarEntity,
  TariffEntity,
  RideEntity,
  TransactionEntity,
  ZoneEntity,
  PromoCodeEntity,
  PromoUseEntity,
  CardEntity,
  CardPaymentEntity,
  ReviewEntity,
];
