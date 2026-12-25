import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { ViewingsService } from './viewings.service.js';

class DiaryQuery {
  @IsISO8601({ strict: true }) from: string;
  @IsISO8601({ strict: true }) to: string;
  @IsOptional() @IsUUID() agentId?: string;
}
class NewViewingDto {
  @IsUUID() leadId: string;
  @IsUUID() listingId: string;
  @IsISO8601({ strict: true }) startsAt: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}
class ChangeViewingDto {
  @IsIn(['confirm', 'move', 'cancel', 'completed', 'no_show']) action: 'confirm' | 'move' | 'cancel' | 'completed' | 'no_show';
  @ValidateIf((o: ChangeViewingDto) => o.action === 'move') @IsISO8601({ strict: true }) startsAt?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

@Controller('viewings')
export class ViewingsController {
  constructor(private readonly viewings: ViewingsService) {}

  @Get() @RequirePermission('leads.read')
  list(@CurrentActor() actor: Actor, @Query() q: DiaryQuery) {
    const from = new Date(q.from);
    const to = new Date(q.to);
    if (!(to > from) || to.getTime() - from.getTime() > 93 * 86_400_000) throw new BadRequestException('Ask for up to three months at a time');
    return this.viewings.list(actor, { from, to, agentId: q.agentId });
  }

  /** Staff book for a lead they look after; the time is confirmed at once. */
  @Post() @RequirePermission('leads.update')
  create(@CurrentActor() actor: Actor, @Body() dto: NewViewingDto) {
    return this.viewings.request({ tenantId: actor.tenantId, leadId: dto.leadId, listingId: dto.listingId, startsAt: new Date(dto.startsAt), actor, confirm: true, note: dto.note });
  }

  @Patch(':id') @HttpCode(200) @RequirePermission('leads.update')
  change(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChangeViewingDto) {
    if (dto.action === 'move') return this.viewings.move(actor, id, new Date(dto.startsAt!));
    if (dto.action === 'confirm') return this.viewings.confirm(actor, id);
    if (dto.action === 'cancel') return this.viewings.cancel(actor, id, dto.reason);
    return this.viewings.finish(actor, id, dto.action);
  }
}
