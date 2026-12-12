import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { config } from './config.js';
import { httpBasics } from './common/http.js';
import { strictValidationPipe, TrimPipe } from './common/validation.js';

export function configureApp(app: Awaited<ReturnType<typeof NestFactory.create>>, opts: { log?: boolean } = {}) {
  app.use(httpBasics({ log: opts.log }));
  // A bulk lead import of 10,000+ rows is a few megabytes; the default 100 kB would refuse it.
  (app as NestExpressApplication).useBodyParser('json', { limit: config.bodyLimit });
  app.enableCors({ origin: config.corsOrigins, credentials: true, exposedHeaders: ['x-request-id'] });
  // The website's server forwards each visitor's address, so rate limits apply per visitor.
  // Only proxies listed in TRUST_PROXY are believed (loopback by default).
  const http = app.getHttpAdapter().getInstance() as { set?: (k: string, v: unknown) => void };
  http.set?.('trust proxy', config.trustProxy);
  app.useGlobalPipes(new TrimPipe(), strictValidationPipe());
  app.enableShutdownHooks();
  return app;
}

async function bootstrap() {
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: false }), { log: process.env.ACCESS_LOG !== 'false' });
  await app.listen(config.port);
  Logger.log(`API listening on http://localhost:${config.port}`, 'Bootstrap');
}

if (process.env.VITEST === undefined) void bootstrap();
