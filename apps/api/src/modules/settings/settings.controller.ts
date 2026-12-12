import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { TenantSettingsPatch } from '@re/shared';
import { SettingsPatchDto } from './settings.dto.js';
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
  update(@CurrentActor() actor: Actor, @Body() patch: SettingsPatchDto) {
    // Drop sections and fields that weren't sent, so the update only touches what changed.
    const clean = JSON.parse(JSON.stringify(patch)) as TenantSettingsPatch;
    return this.settings.update(actor.tenantId, actor.id, clean);
  }
}
