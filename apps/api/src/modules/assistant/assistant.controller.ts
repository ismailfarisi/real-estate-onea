import { Body, Controller, ForbiddenException, Get, Global, Headers, HttpCode, Module, NotFoundException, Param, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CHAT_MAX_TEXT, EXTRA_LANGS, type Lang, LANG_CODES } from '@re/shared';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, Public, RequirePermission } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { listings } from '../../database/schema.js';
import { and, eq } from 'drizzle-orm';
import { AiService } from '../ai/ai.service.js';
import { toAttribution, TrackingDto } from '../public/tracking.dto.js';
import { TranslationsModule } from '../translations/translations.module.js';
import { ViewingsController } from '../viewings/viewings.controller.js';
import { ViewingsService } from '../viewings/viewings.service.js';
import { AssistantService } from './assistant.service.js';
import { ChatsService } from './chats.service.js';
import { InboxService } from './inbox.service.js';
import { WhatsappService } from './whatsapp.service.js';

const Message = () => (target: object, key: string) => {
  IsString()(target, key);
  Length(1, CHAT_MAX_TEXT)(target, key);
  // Something other than spaces, and no control characters beyond new lines.
  Matches(/\S/, { message: 'write a message first' })(target, key);
  Matches(/^[^\u0000-\u0008\u000b\u000c\u000e-\u001f]*$/, { message: 'that message has characters we can\'t read' })(target, key);
};

class SearchDto {
  @IsString() @Length(2, 300) @Matches(/\S/) q: string;
  @IsOptional() @IsIn(LANG_CODES) lang?: Lang;
}
class StartChatDto {
  @Message() text: string;
  @IsOptional() @IsIn(LANG_CODES) lang?: Lang;
  /** The home whose page the chat was opened on. */
  @IsOptional() @IsString() @MaxLength(220) @Matches(/^[a-z0-9-]+$/) listing?: string;
  /** Hidden field: real people leave it empty, bots fill it. */
  @IsOptional() @IsString() @MaxLength(500) website?: string;
  @IsOptional() @ValidateNested() @Type(() => TrackingDto) tracking?: TrackingDto;
}
class ChatTextDto { @Message() text: string }
class AfterQuery { @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(2_000_000_000) after?: number }
class InboxQuery {
  @IsOptional() @IsIn(['waiting', 'staff', 'all']) view?: 'waiting' | 'staff' | 'all';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}
class ApproveDto { @IsOptional() @Message() text?: string }

/** What the website and WhatsApp use. A visitor only ever reaches their own chat, by the key their browser holds. */
@Public()
@Controller('public/:tenant/assistant')
export class PublicAssistantController {
  constructor(@InjectDb() private readonly db: Db, private readonly svc: AssistantService, private readonly chats: ChatsService, private readonly whatsapp: WhatsappService) {}

  private async open(slug: string, what: 'chat' | 'search') {
    const t = await this.svc.tenant(slug);
    if (!(await this.svc.on(t.id))[what]) throw new NotFoundException('The assistant is switched off');
    return t;
  }

  @Post('search')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 15 } })
  async search(@Param('tenant') tenant: string, @Body() dto: SearchDto) {
    const t = await this.open(tenant, 'search');
    return this.svc.search(t, dto.q, this.svc.langFor(t, dto.lang));
  }

  @Post('chats')
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  async start(@Param('tenant') tenant: string, @Body() dto: StartChatDto) {
    const t = await this.open(tenant, 'chat');
    if (dto.website) throw new ForbiddenException();
    const [home] = dto.listing ? await this.db.select({ id: listings.id }).from(listings).where(and(eq(listings.tenantId, t.id), eq(listings.slug, dto.listing), eq(listings.status, 'published'))) : [];
    const { chat, token } = await this.svc.start(t, { channel: 'website', lang: this.svc.langFor(t, dto.lang), listingId: home?.id, attribution: toAttribution(dto.tracking) });
    await this.svc.receive(chat.id, t, dto.text);
    return { token, ...(await this.chats.forVisitor(await this.chats.load(t.id, chat.id))) };
  }

  @Post('chats/messages')
  @HttpCode(200)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  async send(@Param('tenant') tenant: string, @Headers('x-chat-token') token: string | undefined, @Body() dto: ChatTextDto, @Query() q: AfterQuery) {
    const t = await this.svc.tenant(tenant);
    const chat = await this.chats.byToken(t.id, token);
    await this.svc.receive(chat.id, t, dto.text);
    return this.chats.forVisitor(await this.chats.load(t.id, chat.id), q.after);
  }

  /** The website asks for new messages every few seconds while the chat is open. */
  @Get('chats/messages')
  async read(@Param('tenant') tenant: string, @Headers('x-chat-token') token: string | undefined, @Query() q: AfterQuery) {
    const t = await this.svc.tenant(tenant);
    return this.chats.forVisitor(await this.chats.byToken(t.id, token), q.after);
  }

  /** Meta checks this address once when the webhook is set up. */
  @Get('whatsapp')
  async verify(@Param('tenant') tenant: string, @Query('hub.mode') mode?: string, @Query('hub.verify_token') token?: string, @Query('hub.challenge') challenge?: string) {
    if (typeof token !== 'string' || typeof challenge !== 'string' || !/^[\w-]{1,200}$/.test(challenge) || !(await this.whatsapp.verify(tenant, mode, token))) throw new ForbiddenException();
    return challenge;
  }

  @Post('whatsapp')
  @HttpCode(200)
  async incoming(@Param('tenant') tenant: string, @Req() req: { rawBody?: Buffer }, @Headers('x-hub-signature-256') signature: string | undefined, @Body() body: unknown) {
    const { ok } = await this.whatsapp.accept(tenant, req.rawBody, signature, body);
    if (!ok) throw new ForbiddenException('Bad signature');
    return { ok: true };
  }
}

/** The team's side. A person sees the chats of the leads they may see; one with no lead yet is the managers'. */
@Controller('chats')
export class ChatsController {
  constructor(private readonly chats: ChatsService, private readonly inbox: InboxService) {}

  @Get() @RequirePermission('leads.read')
  list(@CurrentActor() actor: Actor, @Query() q: InboxQuery) { return this.chats.inbox(actor, q); }

  @Get(':id') @RequirePermission('leads.read')
  get(@CurrentActor() actor: Actor, @Param('id') id: string) { return this.chats.view(actor, id); }

  @Post(':id/messages/:message/approve') @HttpCode(200) @RequirePermission('leads.update')
  approve(@CurrentActor() actor: Actor, @Param('id') id: string, @Param('message') message: string, @Body() dto: ApproveDto) { return this.inbox.approve(actor, id, message, dto.text); }

  @Post(':id/messages/:message/reject') @HttpCode(200) @RequirePermission('leads.update')
  reject(@CurrentActor() actor: Actor, @Param('id') id: string, @Param('message') message: string) { return this.inbox.reject(actor, id, message); }

  @Post(':id/reply') @HttpCode(200) @RequirePermission('leads.update')
  reply(@CurrentActor() actor: Actor, @Param('id') id: string, @Body() dto: ChatTextDto) { return this.inbox.reply(actor, id, dto.text); }

  @Post(':id/take') @HttpCode(200) @RequirePermission('leads.update')
  take(@CurrentActor() actor: Actor, @Param('id') id: string) { return this.inbox.take(actor, id); }

  @Post(':id/hand-back') @HttpCode(200) @RequirePermission('leads.update')
  handBack(@CurrentActor() actor: Actor, @Param('id') id: string) { return this.inbox.handBack(actor, id); }

  @Post(':id/close') @HttpCode(200) @RequirePermission('leads.update')
  close(@CurrentActor() actor: Actor, @Param('id') id: string) { return this.inbox.close(actor, id); }
}

@Controller('assistant')
export class AssistantAdminController {
  constructor(private readonly ai: AiService) {}
  /** How the assistant is set up and what it has cost this month. */
  @Get('report') @RequirePermission('settings.manage')
  report(@CurrentActor() actor: Actor) { return this.ai.report(actor.tenantId); }
}

@Global()
@Module({
  imports: [TranslationsModule],
  controllers: [PublicAssistantController, ChatsController, AssistantAdminController, ViewingsController],
  providers: [ChatsService, AssistantService, InboxService, WhatsappService, ViewingsService],
  exports: [ChatsService, AssistantService, ViewingsService],
})
export class AssistantModule {}
