import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { config } from './config.js';
import { AlertingExceptionFilter, alerts } from './common/alerts.js';
import { httpBasics } from './common/http.js';
import { strictValidationPipe, TrimPipe } from './common/validation.js';

export function configureApp(app: Awaited<ReturnType<typeof NestFactory.create>>, opts: { log?: boolean } = {}) {
  app.use(httpBasics({ log: opts.log }));
  // A bulk lead import of 10,000+ rows is a few megabytes; the default 100 kB would refuse it.
  // Lead webhooks keep the exact bytes received, so Meta's signature over them can be checked.
  const keepRaw = (req: { url?: string; rawBody?: Buffer }, _res: unknown, buf: Buffer) => {
    if (/\/inbound\/|\/assistant\/whatsapp/.test(req.url ?? '')) req.rawBody = buf;
  };
  (app as NestExpressApplication).useBodyParser('json', { limit: config.bodyLimit, verify: keepRaw } as never);
  app.enableCors({ origin: config.corsOrigins, credentials: true, exposedHeaders: ['x-request-id'] });
  // The website's server forwards each visitor's address, so rate limits apply per visitor.
  // Only proxies listed in TRUST_PROXY are believed (loopback by default).
  const http = app.getHttpAdapter().getInstance() as { set?: (k: string, v: unknown) => void };
  http.set?.('trust proxy', config.trustProxy);
  app.useGlobalPipes(new TrimPipe(), strictValidationPipe());
  // Server errors post to ALERT_WEBHOOK_URL (when set) before Nest answers as usual.
  app.useGlobalFilters(new AlertingExceptionFilter(app.getHttpAdapter()));
  app.enableShutdownHooks();
  return app;
}

async function bootstrap() {
  process.on('unhandledRejection', (reason) => {
    Logger.error(reason instanceof Error ? (reason.stack ?? reason.message) : String(reason), 'Process');
    void alerts().notify('process:unhandledRejection', `Unhandled error: ${reason instanceof Error ? reason.message : String(reason)}`);
  });
  const app = configureApp(await NestFactory.create(AppModule, { bufferLogs: false }), { log: process.env.ACCESS_LOG !== 'false' });
  await app.listen(config.port);
  Logger.log(`API listening on http://localhost:${config.port}`, 'Bootstrap');
}

if (process.env.VITEST === undefined) void bootstrap();
