import {
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import type { IPayload } from '../../common/interface';
import { config } from '../../config';
import { CryptoService } from '../../infrastructure/lib/crypto.service';
import { TokenService } from '../../infrastructure/lib/token.service';
import { successRes } from '../../infrastructure/response';
import { UserService } from '../user/user.service';
import { RegisterDto, SignInDto } from './auth.dto';

export const REFRESH_COOKIE = 'refreshToken';

const cookieOptions = {
  httpOnly: true, // brauzerdagi JavaScript o'qiy olmaydi
  sameSite: 'lax' as const,
  secure: config.isProduction,
  path: '/api/v1/auth',
};

@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly crypto: CryptoService,
    private readonly tokenService: TokenService,
  ) {}

  async register(dto: RegisterDto, res: Response) {
    const user = await this.userService.createUser(dto);
    return successRes(await this.giveTokens(user, res), 201);
  }

  async signIn({ email, password }: SignInDto, res: Response) {
    const user = await this.userService.findWithPassword(email);
    const ok =
      user && (await this.crypto.compare(password, user.hashed_password));
    // Qaysi biri xato ekanini aytmaymiz
    if (!ok) throw new UnauthorizedException("Email yoki parol noto'g'ri");
    if (!user.is_active) throw new ForbiddenException('Akkaunt bloklangan');
    return successRes(await this.giveTokens(user, res));
  }

  // Access token tugaganda refresh token orqali yangisini olish.
  // Bloklangan bo'lsa yoki roli o'zgargan bo'lsa, shu yerda bilinadi.
  async newToken(refreshToken: string | undefined) {
    if (!refreshToken) throw new UnauthorizedException('Qaytadan kiring');
    const { id } = await this.tokenService.verifyRefresh(refreshToken);
    const user = await this.userService.findById(id);
    if (!user) throw new UnauthorizedException('Foydalanuvchi topilmadi');
    if (!user.is_active) throw new ForbiddenException('Akkaunt bloklangan');
    return successRes({
      token: await this.tokenService.access(user),
      role: user.role,
    });
  }

  signOut(res: Response) {
    res.clearCookie(REFRESH_COOKIE, cookieOptions);
    return successRes({});
  }

  private async giveTokens(user: IPayload, res: Response) {
    res.cookie(REFRESH_COOKIE, await this.tokenService.refresh(user), {
      ...cookieOptions,
      maxAge: config.token.refreshMs,
    });
    return { token: await this.tokenService.access(user), role: user.role };
  }
}
