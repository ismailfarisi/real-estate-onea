import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { ListingsModule } from '../listings/listings.module.js';
import { BatchQuery, DecisionDto, ListUnitDto, PriceListDto, SourceDto, UnitDto, UnitQuery } from './inventory.dto.js';
import { InventoryService } from './inventory.service.js';
import { PROVIDERS } from './providers.js';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  @Get('sources') @RequirePermission('listings.read')
  sources(@CurrentActor() actor: Actor) {
    return this.inventory.sources(actor);
  }

  @Get('providers') @RequirePermission('listings.approve')
  providers() {
    return PROVIDERS.map(({ key, label, hint }) => ({ key, label, hint }));
  }

  /** The project pages units can belong to. */
  @Get('projects') @RequirePermission('listings.approve')
  projects(@CurrentActor() actor: Actor) {
    return this.inventory.projects(actor);
  }

  @Post('sources') @RequirePermission('listings.approve')
  add(@CurrentActor() actor: Actor, @Body() dto: SourceDto) {
    return this.inventory.saveSource(actor, dto);
  }

  @Patch('sources/:id') @RequirePermission('listings.approve')
  save(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SourceDto) {
    return this.inventory.saveSource(actor, dto, id);
  }

  @Post('sources/:id/lists') @RequirePermission('listings.update')
  upload(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PriceListDto) {
    return this.inventory.upload(actor, id, dto);
  }

  @Post('sources/:id/check') @HttpCode(200) @RequirePermission('listings.update')
  check(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.check(actor, id);
  }

  @Get('lists') @RequirePermission('listings.update')
  lists(@CurrentActor() actor: Actor, @Query() q: BatchQuery) {
    return this.inventory.batches(actor, q);
  }

  @Get('lists/:id') @RequirePermission('listings.update')
  list(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.batch(actor, id);
  }

  @Post('lists/:id/decision') @HttpCode(200) @RequirePermission('listings.approve')
  decide(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DecisionDto) {
    return this.inventory.decide(actor, id, dto);
  }

  @Get('units') @RequirePermission('listings.read')
  units(@CurrentActor() actor: Actor, @Query() q: UnitQuery) {
    return this.inventory.units(actor, q);
  }

  @Get('units/:id') @RequirePermission('listings.read')
  unit(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventory.unit(actor, id);
  }

  @Patch('units/:id') @RequirePermission('listings.approve')
  setUnit(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UnitDto) {
    return this.inventory.setUnit(actor, id, dto);
  }

  @Post('units/:id/listing') @RequirePermission('listings.create')
  listUnit(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ListUnitDto) {
    return this.inventory.listUnit(actor, id, dto.agentId);
  }

  /** Live listings nobody has confirmed for a while, and ones that look like the same home. */
  @Get('checks') @RequirePermission('listings.update')
  checks(@CurrentActor() actor: Actor) {
    return this.inventory.checks(actor);
  }
}

@Global()
@Module({ imports: [ListingsModule], controllers: [InventoryController], providers: [InventoryService], exports: [InventoryService] })
export class InventoryModule {}
