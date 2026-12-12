import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Module, NotFoundException, Param, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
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
  async file(@Param('tenant') t: string, @Param('year') y: string, @Param('month') m: string, @Param('file') f: string, @Res({ passthrough: true }) res: { setHeader(k: string, v: string): void }) {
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
    return new StreamableFile(body);
  }
}

@Module({ controllers: [MediaController], providers: [{ provide: STORAGE, useFactory: makeStorage }] })
export class MediaModule {}

