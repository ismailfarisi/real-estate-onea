import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import type { Actor } from '../../common/actor.js';
import { CurrentActor } from '../../common/decorators.js';
import { NotificationsService } from './notifications.service.js';

class ListQuery {
  @IsOptional() @IsIn(['true', 'false']) unread?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

class MarkReadDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('all', { each: true }) ids: string[];
}

class KindPrefs {
  @IsOptional() @IsBoolean() lead_assigned?: boolean;
  @IsOptional() @IsBoolean() lead_escalated_to_you?: boolean;
  @IsOptional() @IsBoolean() lead_escalated_away?: boolean;
  @IsOptional() @IsBoolean() lead_returned_to_pool?: boolean;
  @IsOptional() @IsBoolean() follow_up_due?: boolean;
}

class PrefsDto {
  @IsOptional() @ValidateNested() @Type(() => KindPrefs) email?: KindPrefs;
  @IsOptional() @ValidateNested() @Type(() => KindPrefs) whatsapp?: KindPrefs;
}

/** Each person's own alerts. Anyone signed in; nobody sees another person's. */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly svc: NotificationsService) {}

  @Get()
  list(@CurrentActor() actor: Actor, @Query() q: ListQuery) {
    return this.svc.list(actor.id, q);
  }

  @Get('unread-count')
  async unread(@CurrentActor() actor: Actor) {
    return { count: await this.svc.unreadCount(actor.id) };
  }

  @Post('read')
  @HttpCode(200)
  read(@CurrentActor() actor: Actor, @Body() dto: MarkReadDto) {
    return this.svc.markRead(actor.id, dto.ids);
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentActor() actor: Actor) {
    return this.svc.markRead(actor.id, 'all');
  }

  @Post(':id/read')
  @HttpCode(200)
  readOne(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.markRead(actor.id, [id]);
  }

  @Get('preferences')
  prefs(@CurrentActor() actor: Actor) {
    return this.svc.preferences(actor.id, actor.tenantId);
  }

  @Put('preferences')
  setPrefs(@CurrentActor() actor: Actor, @Body() dto: PrefsDto) {
    return this.svc.setPreferences(actor.id, actor.tenantId, JSON.parse(JSON.stringify(dto)));
  }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationsService], exports: [NotificationsService] })
export class NotificationsModule {}
