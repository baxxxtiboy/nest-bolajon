import { Injectable } from '@nestjs/common';
import { compare, hash } from 'bcrypt';

@Injectable()
export class CryptoService {
  hash(password: string): Promise<string> {
    return hash(password, 10);
  }

  compare(password: string, hashed: string): Promise<boolean> {
    return compare(password, hashed);
  }
}
