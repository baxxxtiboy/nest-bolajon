export enum UserRole {
  SUPER_ADMIN = 'superAdmin', // hamma narsaga ruxsat, adminlarni boshqaradi
  ADMIN = 'admin', // mashinalar, safarlar, tariflar, hududlar, promokodlar
  USER = 'user', // oddiy mijoz: mashina ijaraga oladi
}

export enum CarStatus {
  AVAILABLE = 'available', // bo'sh, olish mumkin
  RESERVED = 'reserved', // kimdir bron qilgan (bir necha daqiqa)
  IN_RIDE = 'in_ride', // safarda
  MAINTENANCE = 'maintenance', // ta'mirda / zaryadda
  OFFLINE = 'offline', // ishlatilmaydi (yo'qolgan, o'chirilgan)
}

export enum RideStatus {
  ACTIVE = 'active', // ketyapti
  PAUSED = 'paused', // ota-ona motorni to'xtatgan (vaqt davom etadi)
  FINISHED = 'finished', // tugadi (vaqt tugadi yoki ota-ona tugatdi)
}

// Hali tugamagan safar
export const OPEN_RIDE = [RideStatus.ACTIVE, RideStatus.PAUSED];

export enum TxType {
  TOPUP = 'topup', // hamyonni to'ldirish
  RIDE = 'ride', // safar uchun yechildi
  PROMO = 'promo', // promokod bonusi
  ADJUST = 'adjust', // admin qo'lda o'zgartirdi (bonus yoki qaytarish)
}

// Karta ulash va to'lov tizimlari
export enum CardProvider {
  PAYME = 'payme',
  CLICK = 'click',
  UZUM = 'uzum',
}

export enum CardStatus {
  PENDING = 'pending', // SMS kod yoki Uzum sahifasi kutilyapti
  ACTIVE = 'active', // tasdiqlangan, pul yechish mumkin
}

export enum CardPaymentStatus {
  PENDING = 'pending', // to'lov tizimidan aniq javob hali yo'q
  PAID = 'paid', // pul yechildi, hamyonga qo'shildi
  FAILED = 'failed', // rad etildi, hamyonga hech narsa qo'shilmadi
}

// Safar nima sababdan tugadi
export enum FinishReason {
  TIME_UP = 'time_up', // paket vaqti tugadi (avtomatik)
  PARENT = 'parent', // ota-ona ilovadan tugatdi
  ADMIN = 'admin', // operator tugatdi
}
