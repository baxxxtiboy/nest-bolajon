import type { UserRole } from '../enum';

// JWT token ichida saqlanadigan ma'lumot
export interface IPayload {
  id: string;
  role: UserRole;
}

// Barcha muvaffaqiyatli javoblar shu ko'rinishda
export interface ISuccessRes<T> {
  statusCode: number;
  message: string;
  data: T;
}

export interface IPageRes<T> extends ISuccessRes<T[]> {
  totalElements: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
}
