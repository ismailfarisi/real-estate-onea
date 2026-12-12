import { BadRequestException, Body, Controller, Get, Patch } from '@nestjs/common';
import type { TenantSettingsPatch } from '@re/shared';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { SettingsService } from './settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(@CurrentActor() actor: Actor) {
    return this.settings.get(actor.tenantId);
  }

  @Patch()
  @RequirePermission('settings.manage')
  update(@CurrentActor() actor: Actor, @Body() patch: TenantSettingsPatch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new BadRequestException('Send an object of settings sections');
    return this.settings.update(actor.tenantId, actor.id, patch);
  }
}
