import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PUBLIC_KEY, ROLES_KEY } from '../decorator';
import { UserRole } from '../enum';

// 2-qo'riqchi: shu ishga ruxsati bormi (rol)
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) {
      return true;
    }

    const roles = this.reflector.getAllAndOverride<UserRole[]>(
      ROLES_KEY,
      targets,
    );
    if (!roles?.length) return true;

    const { user } = ctx.switchToHttp().getRequest();
    // Bosh adminga hamma narsa mumkin
    if (user.role === UserRole.SUPER_ADMIN || roles.includes(user.role)) {
      return true;
    }
    throw new ForbiddenException("Sizda bunga ruxsat yo'q");
  }
}
