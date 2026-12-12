import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { config } from './config.js';
import { strictValidationPipe, TrimPipe } from './common/validation.js';

export function configureApp(app: Awaited<ReturnType<typeof NestFactory.create>>) {
  app.enableCors({ origin: config.corsOrigins, credentials: true });
  // The website's server forwards each visitor's address, so rate limits apply per visitor.
  // Only proxies listed in TRUST_PROXY are believed (loopback by default).
  const http = app.getHttpAdapter().getInstance() as { set?: (k: string, v: unknown) => void };
  http.set?.('trust proxy', config.trustProxy);
  app.useGlobalPipes(new TrimPipe(), strictValidationPipe());
  app.enableShutdownHooks();
  return app;
}

async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: false }));
  await app.listen(config.port);
  Logger.log(`API listening on http://localhost:${config.port}`, 'Bootstrap');
}

if (process.env.VITEST === undefined) void bootstrap();
