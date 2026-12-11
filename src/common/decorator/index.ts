import {
  ExecutionContext,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import type { UserRole } from '../enum';

export const PUBLIC_KEY = 'public';
export const ROLES_KEY = 'roles';

// @Public() - token kerak emas. Yozilmasa, har bir yo'l token so'raydi.
export const Public = () => SetMetadata(PUBLIC_KEY, true);

// @Roles(UserRole.ADMIN) - faqat shu rollar kira oladi
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

// @CurrentUser() user: IPayload - tokendagi foydalanuvchi
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user,
);

// @Cookie('refreshToken') token: string
export const Cookie = createParamDecorator(
  (name: string, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest().cookies?.[name],
);
