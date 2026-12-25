import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Inject, Module, NotFoundException, Param, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { SkipThrottle } from '@nestjs/throttler';
import { UPLOAD_RULES, type UploadKind } from '@re/shared';
import { IsIn, IsOptional } from 'class-validator';
import { randomUUID } from 'node:crypto';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { CurrentActor, Public, RequirePermission } from '../../common/decorators.js';
import { LocalStorage, makeStorage, type Storage } from './storage.js';
import { problemWith, sniff } from './file-check.js';

const STORAGE = Symbol('Storage');
const MAX_BYTES = Math.max(...Object.values(UPLOAD_RULES).map((r) => r.maxBytes));
/** tenant id / year / month / random id . extension: nothing from the uploader's file name ends up in it. */
const KEY = /^[0-9a-f-]{36}\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf|mp4)$/;
const TYPES: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', mp4: 'video/mp4' };

interface Upload {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

class UploadDto {
  /** What the form expects; leave out to accept any allowed kind. */
  @IsOptional() @IsIn(Object.keys(UPLOAD_RULES)) kind?: UploadKind;
}

/**
 * The part of a file a player asks for. Safari plays a video only from a server that answers these.
 * Anything but one plain range is answered with the whole file, as the HTTP standard allows.
 */
function byteRange(header: string | undefined, size: number): { from: number; to: number } | 'outside' | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (m[1] && m[2] && Number(m[2]) < from) return null;
  return from >= size ? 'outside' : { from, to };
}

@Controller('media')
class MediaController {
  constructor(
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly audit: AuditService,
  ) {}

  /** Upload one photo, floor plan, brochure or video. Returns the address to put in a listing or page. */
  @Post()
  @HttpCode(201)
  @RequirePermission('media.upload')
  @UseInterceptors(FileInterceptor('file', { /* no dest: kept in memory, checked, then stored */ limits: { fileSize: MAX_BYTES, files: 1, fields: 2, parts: 3 } }))
  async upload(@CurrentActor() actor: Actor, @UploadedFile() file: Upload | undefined, @Body() dto: UploadDto) {
    if (!file) throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: 'Choose a file to upload', errors: [{ field: 'file', messages: ['Choose a file to upload'] }] });
    const problem = problemWith(file, dto.kind);
    if (problem) throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: problem, errors: [{ field: 'file', messages: [problem] }] });
    const type = sniff(file.buffer)!;
    const now = new Date();
    const key = `${actor.tenantId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${type.ext}`;
    const url = await this.storage.put(key, file.buffer, type.mime);
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'media.uploaded', entity: 'media', data: { key, kind: type.kind, bytes: file.size } });
    return { url, kind: type.kind, contentType: type.mime, bytes: file.size };
  }

  /** Serves files kept by the local driver. With S3, files are served by the store (or its CDN) instead. */
  @Public()
  @SkipThrottle()
  @Get(':tenant/:year/:month/:file')
  async file(@Param('tenant') t: string, @Param('year') y: string, @Param('month') m: string, @Param('file') f: string, @Headers('range') range: string | undefined, @Res({ passthrough: true }) res: { setHeader(k: string, v: string): void; status(code: number): unknown }) {
    const key = `${t}/${y}/${m}/${f}`;
    if (!(this.storage instanceof LocalStorage) || !KEY.test(key)) throw new NotFoundException();
    let body: Buffer;
    try {
      body = await this.storage.read(key);
    } catch {
      throw new NotFoundException();
    }
    res.setHeader('Content-Type', TYPES[key.split('.').pop()!]);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    // Landing pages run on their own domains, which the API-wide "same-site" would keep these files from.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Accept-Ranges', 'bytes');
    const part = byteRange(range, body.length);
    if (part === 'outside') {
      res.status(416);
      res.setHeader('Content-Range', `bytes */${body.length}`);
      return;
    }
    if (part) {
      res.status(206);
      res.setHeader('Content-Range', `bytes ${part.from}-${part.to}/${body.length}`);
      body = body.subarray(part.from, part.to + 1);
    }
    return new StreamableFile(body, { length: body.length });
  }
}

@Module({ controllers: [MediaController], providers: [{ provide: STORAGE, useFactory: makeStorage }] })
export class MediaModule {}

