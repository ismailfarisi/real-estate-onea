import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { CreateDealDto, PayoutDto, SplitsDto, UpdateDealDto } from './deals.dto.js';
import { DealsService } from './deals.service.js';

@Controller('deals')
export class DealsController {
  constructor(private readonly deals: DealsService) {}

  @Get()
  @RequirePermission('deals.read')
  list(@CurrentActor() actor: Actor, @Query('status') status?: string) {
    return this.deals.list(actor, status);
  }

  @Get(':id')
  @RequirePermission('deals.read')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.deals.get(actor, id);
  }

  @Post()
  @RequirePermission('deals.manage')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateDealDto) {
    return this.deals.create(actor, dto);
  }

  @Patch(':id')
  @RequirePermission('deals.manage')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDealDto) {
    return this.deals.update(actor, id, dto);
  }

  @Put(':id/splits')
  @RequirePermission('deals.manage')
  splits(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SplitsDto) {
    return this.deals.setSplits(actor, id, dto.splits);
  }

  @Patch('splits/:splitId/payout')
  @RequirePermission('deals.payout')
  payout(@CurrentActor() actor: Actor, @Param('splitId', ParseUUIDPipe) splitId: string, @Body() dto: PayoutDto) {
    return this.deals.setPayout(actor, splitId, dto.status);
  }
}
