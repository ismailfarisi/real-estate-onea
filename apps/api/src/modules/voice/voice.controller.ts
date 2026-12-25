import { Body, CanActivate, Controller, ExecutionContext, Get, Global, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, UnauthorizedException, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import { CALL_ENDS, type CallEnd, CONSENT_WAYS, type ConsentWay, type Lang, LANG_CODES } from '@re/shared';
import { IsBoolean, IsIn, IsISO8601, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, Public, RequirePermission } from '../../common/decorators.js';
import { sameSecret } from '../../common/secrets.js';
import { config } from '../../config.js';
import { AssistantModule } from '../assistant/assistant.controller.js';
import { LeadsModule } from '../leads/leads.module.js';
import { VoiceService } from './voice.service.js';

class StartCallDto {
  @IsOptional() @IsIn(LANG_CODES) lang?: Lang;
  @IsOptional() @IsString() @MaxLength(220) @Matches(/^[a-z0-9-]+$/) listing?: string;
}
class HeardDto {
  @IsString() @Length(1, 4000) text: string;
  @IsString() @Matches(/^[\w-]{1,60}$/) turn: string;
}
class EndDto { @IsIn(CALL_ENDS) end: CallEnd }
class ConsentDto {
  @IsIn(CONSENT_WAYS) way: ConsentWay;
  /** What they agreed to, as they said or signed it. */
  @IsString() @Length(5, 500) words: string;
  @IsISO8601({ strict: true }) givenAt: string;
}
class ConsentChangeDto {
  @IsOptional() @IsBoolean() revoke?: boolean;
  @IsOptional() @IsBoolean() dncrClear?: boolean;
}
class DialDto {
  @IsString() @Length(5, 160) @Matches(/^[^<>\u0000-\u001f]+$/) about: string;
  @IsOptional() @IsIn(LANG_CODES) language?: Lang;
}

/** Only our own voice agent, by the secret it shares with this server. */
@Injectable()
class AgentGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const given = ctx.switchToHttp().getRequest<{ headers: Record<string, string | undefined> }>().headers['x-voice-key'];
    if (!config.voice || !sameSecret(given, config.voice.secret)) throw new UnauthorizedException();
    return true;
  }
}

@Public()
@Controller('public/:tenant/assistant/calls')
class PublicCallsController {
  constructor(private readonly voice: VoiceService) {}

  @Post()
  @Throttle({ default: { ttl: 600_000, limit: 5 } })
  start(@Param('tenant') tenant: string, @Body() dto: StartCallDto) {
    return this.voice.startWeb(tenant, dto);
  }
}

@Public()
@SkipThrottle()
@UseGuards(AgentGuard)
@Controller('voice/calls/:id')
class AgentController {
  constructor(private readonly voice: VoiceService) {}

  @Post('open') @HttpCode(200)
  open(@Param('id', ParseUUIDPipe) id: string) {
    return this.voice.open(id);
  }

  @Post('heard') @HttpCode(200)
  heard(@Param('id', ParseUUIDPipe) id: string, @Body() dto: HeardDto) {
    return this.voice.heard(id, dto);
  }

  @Post('end') @HttpCode(200)
  end(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EndDto) {
    return this.voice.ended(id, dto.end);
  }
}

@Controller('calls')
class CallsController {
  constructor(private readonly voice: VoiceService) {}

  @Get() @RequirePermission('leads.read')
  list(@CurrentActor() actor: Actor) {
    return this.voice.list(actor);
  }

  @Get('leads/:id') @RequirePermission('leads.read')
  lead(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.voice.forLead(actor, id);
  }

  @Post('leads/:id/consent') @RequirePermission('leads.update')
  consent(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConsentDto) {
    return this.voice.addConsent(actor, id, { ...dto, givenAt: new Date(dto.givenAt) });
  }

  @Patch('leads/:id/consent') @RequirePermission('leads.update')
  change(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ConsentChangeDto) {
    return this.voice.changeConsent(actor, id, dto);
  }

  @Post('leads/:id/dial') @RequirePermission('leads.update')
  dial(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DialDto) {
    return this.voice.dial(actor, id, dto);
  }
}

@Global()
@Module({ imports: [AssistantModule, LeadsModule], controllers: [PublicCallsController, AgentController, CallsController], providers: [VoiceService, AgentGuard], exports: [VoiceService] })
export class VoiceModule {}
