import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { BufferLogger } from './logs/buffer-logger';
import { LogBufferService } from './logs/log-buffer.service';

async function bootstrap() {
  const logger = new BufferLogger();
  const app = await NestFactory.create(AppModule, { logger });

  // Nest가 LogBufferService 인스턴스를 만든 후 Logger와 바인딩
  const buffer = app.get(LogBufferService);
  logger.bind(buffer);

  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: false,
    }),
  );
  app.enableCors({
    origin: (process.env.CORS_ORIGIN ?? 'http://localhost:3000').split(','),
    credentials: true,
  });

  const port = parseInt(process.env.PORT || '3001', 10);
  await app.listen(port);
  console.log(`API listening on http://localhost:${port}/api`);
}
bootstrap();
