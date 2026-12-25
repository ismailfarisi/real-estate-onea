import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { SecretsService } from './secrets.service.js';

/** Tokens are long runs of letters, digits and a few symbols; an empty value removes the key. */
const Token = () => (target: object, key: string) => {
  IsOptional()(target, key);
  IsString()(target, key);
  MaxLength(1000)(target, key);
  Matches(/^$|^[A-Za-z0-9._~+/=|:-]{8,1000}$/, { message: `${key} doesn't look like an access token or key` })(target, key);
};

export class SecretsDto {
  @Token() metaAccessToken?: string;
  @Token() metaAppSecret?: string;
  @Token() metaVerifyToken?: string;
  @Token() metaPageToken?: string;
  @Token() tiktokAccessToken?: string;
  @Token() pfApiKey?: string;
  @Token() pfApiSecret?: string;
  @Token() pfWebhookSecret?: string;
  @Token() aiKey?: string;
  @Token() whatsappToken?: string;
  @Token() whatsappAppSecret?: string;
  @Token() whatsappVerifyToken?: string;
}

@Controller('settings')
@RequirePermission('settings.manage')
export class SecretsController {
  constructor(private readonly secrets: SecretsService) {}

  /** Which keys are set. Never the keys themselves. */
  @Get('secrets')
  status(@CurrentActor() actor: Actor) {
    return this.secrets.status(actor.tenantId);
  }

  @Put('secrets')
  update(@CurrentActor() actor: Actor, @Body() dto: SecretsDto) {
    return this.secrets.update(actor.tenantId, actor.id, JSON.parse(JSON.stringify(dto)));
  }

  /** A new key for portals and lead forms; the answer is the only time it is shown. */
  @Post('secrets/inbound-key')
  @HttpCode(200)
  async rotate(@CurrentActor() actor: Actor) {
    return { inboundKey: await this.secrets.rotateInboundKey(actor.tenantId, actor.id) };
  }
}
