import { Body, Controller, Delete, Get, Module, Param, ParseEnumPipe, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { EXTRA_LANGS, TRANSLATABLE_ENTITIES, type Lang, type TranslatableEntity } from '@re/shared';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { page } from '../../common/util.js';
import { IsSmallJson } from '../../common/validation.js';
import { TranslationsService, type TranslationState } from './translations.service.js';

const LangParam = () => Param('lang', new ParseEnumPipe(Object.fromEntries(EXTRA_LANGS.map((l) => [l, l]))));
const EntityParam = () => Param('entity', new ParseEnumPipe(Object.fromEntries(TRANSLATABLE_ENTITIES.map((e) => [e, e]))));

class ListQuery {
  @IsOptional() @IsIn(['missing', 'machine', 'checked', 'outdated']) state?: TranslationState;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

class SaveTranslationDto {
  /** Field name to text; an empty field shows the English. */
  @IsSmallJson(120_000, 1) fields: Record<string, string>;
  /** The person saving speaks the language and has read all of it. */
  @IsOptional() @IsBoolean() checked?: boolean;
}

@Controller('translations')
class TranslationsController {
  constructor(private readonly svc: TranslationsService) {}

  @Get(':lang/:entity')
  @RequirePermission('cms.manage')
  async list(@CurrentActor() actor: Actor, @LangParam() lang: Lang, @EntityParam() entity: TranslatableEntity, @Query() q: ListQuery) {
    const p = page({ page: q.page, pageSize: q.pageSize ?? 50 });
    return { ...(await this.svc.list(actor.tenantId, lang, entity, q.state, p)), page: p.page, pageSize: p.pageSize };
  }

  @Get(':lang/:entity/:id')
  @RequirePermission('cms.manage')
  get(@CurrentActor() actor: Actor, @LangParam() lang: Lang, @EntityParam() entity: TranslatableEntity, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.get(actor.tenantId, lang, entity, id);
  }

  @Put(':lang/:entity/:id')
  @RequirePermission('cms.manage')
  save(@CurrentActor() actor: Actor, @LangParam() lang: Lang, @EntityParam() entity: TranslatableEntity, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SaveTranslationDto) {
    return this.svc.save(actor, lang, entity, id, dto.fields, dto.checked === true);
  }

  @Delete(':lang/:entity/:id')
  @RequirePermission('cms.manage')
  remove(@CurrentActor() actor: Actor, @LangParam() lang: Lang, @EntityParam() entity: TranslatableEntity, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(actor, lang, entity, id);
  }
}

@Module({ controllers: [TranslationsController], providers: [TranslationsService], exports: [TranslationsService] })
export class TranslationsModule {}
