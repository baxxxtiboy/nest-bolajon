import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CryptoService } from './crypto.service';
import { NotifyService } from './notify.service';
import { TokenService } from './token.service';
import { TransactionService } from './transaction.service';

const services = [
  CryptoService,
  NotifyService,
  TokenService,
  TransactionService,
];

// Global: boshqa modullarda qayta import qilish shart emas
@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: services,
  exports: services,
})
export class LibModule {}
