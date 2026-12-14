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

// Baza samokat bilan umumiy (bitta sxema): users, transactions, cards, card_payments,
// promo_codes, promo_uses - ikkala loyihada bir xil, ularni o'zgartirmang!
// Faqat Bolajonniki 'bolajon_' bilan boshlanadi (bolajon_cars, bolajon_rides ...).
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
