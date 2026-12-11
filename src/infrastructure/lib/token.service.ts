import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { IPayload } from '../../common/interface';
import { config } from '../../config';

const { accessKey, accessTime, refreshKey, refreshTime } = config.token;

@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  access({ id, role }: IPayload): Promise<string> {
    return this.jwt.signAsync(
      { id, role },
      { secret: accessKey, expiresIn: accessTime },
    );
  }

  refresh({ id, role }: IPayload): Promise<string> {
    return this.jwt.signAsync(
      { id, role },
      { secret: refreshKey, expiresIn: refreshTime },
    );
  }

  verifyAccess(token: string): Promise<IPayload> {
    return this.verify(token, accessKey);
  }

  verifyRefresh(token: string): Promise<IPayload> {
    return this.verify(token, refreshKey);
  }

  private async verify(token: string, secret: string): Promise<IPayload> {
    try {
      return await this.jwt.verifyAsync<IPayload>(token, { secret });
    } catch {
      throw new UnauthorizedException("Token noto'g'ri yoki muddati tugagan");
    }
  }
}
