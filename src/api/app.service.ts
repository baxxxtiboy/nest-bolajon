import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { join } from 'node:path';
import { config } from '../config';
import { AllExceptionFilter } from '../infrastructure/exception/all-exception.filter';
import { AppModule } from './app.module';

const API = 'api/v1';

export class Application {
  static async main(): Promise<void> {
    const app = await NestFactory.create(AppModule);
    Application.setup(app);
    await app.listen(config.port);
    const url = `http://localhost:${config.port}`;
    const log = new Logger('Server');
    log.log(`Mijoz ilovasi: ${url}/`);
    log.log(`Admin panel:   ${url}/admin/`);
    log.log(`API (Swagger): ${url}/${API}`);
  }

  // Testlar ham aynan shu sozlamalardan foydalanadi
  static setup(app: INestApplication): void {
    // public/ papkasi: mijoz ilovasi (/) va admin panel (/admin/)
    const express = app as NestExpressApplication;
    const root = join(__dirname, '..', '..');
    // extensions: /login -> login.html
    express.useStaticAssets(join(root, 'public'), { extensions: ['html'] });
    // Xarita kutubxonasi (Leaflet) npm paketidan beriladi, CDN shart emas
    express.useStaticAssets(join(root, 'node_modules', 'leaflet', 'dist'), {
      prefix: '/vendor/leaflet/',
    });
    // QR o'qish kutubxonasi (kamera BarcodeDetector'ni bilmasa ishlatiladi)
    express.useStaticAssets(join(root, 'node_modules', 'jsqr', 'dist'), {
      prefix: '/vendor/jsqr/',
    });
    app.setGlobalPrefix(API);
    app.use(cookieParser());
    app.useGlobalFilters(new AllExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    const swagger = new DocumentBuilder()
      .setTitle(`${config.siteName} API`)
      .setDescription(
        'Mashina ijarasi: xarita, bron, safar (QR), hamyon, promokod, admin. ' +
          'JWT: access token (15 daqiqa) Authorization headerda, ' +
          'refresh token (30 kun) cookie da. Mashina qurilmalari: X-Device-Key.',
      )
      .setVersion('1.0')
      .addBearerAuth()
      .addSecurityRequirements('bearer')
      .build();
    SwaggerModule.setup(API, app, () =>
      SwaggerModule.createDocument(app, swagger),
    );
  }
}
