import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { Cookie, Public } from '../../common/decorator';
import { RegisterDto, SignInDto } from './auth.dto';
import { AuthService, REFRESH_COOKIE } from './auth.service';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // Akkaunt yaratish (har doim oddiy mijoz bo'lib ochiladi)
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.register(dto, res);
  }

  // Parol topishga urinishlarga qarshi: minutiga 5 marta
  @Post('signin')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  signIn(@Body() dto: SignInDto, @Res({ passthrough: true }) res: Response) {
    return this.authService.signIn(dto, res);
  }

  // Yangi access token (refresh token cookie'da keladi)
  @Post('token')
  @HttpCode(200)
  newToken(@Cookie(REFRESH_COOKIE) token: string | undefined) {
    return this.authService.newToken(token);
  }

  @Post('signout')
  @HttpCode(200)
  signOut(@Res({ passthrough: true }) res: Response) {
    return this.authService.signOut(res);
  }
}
