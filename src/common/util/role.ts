import { UserRole } from '../enum';
import type { IPayload } from '../interface';

export function isAdmin(user: Pick<IPayload, 'role'>): boolean {
  return user.role === UserRole.ADMIN || user.role === UserRole.SUPER_ADMIN;
}

// Katta-kichik harfga qaramay qidirish uchun: "%ali%"
export function likeText(text: string): string {
  return `%${text
    .trim()
    .toLowerCase()
    .replace(/[%_\\]/g, '')}%`;
}
