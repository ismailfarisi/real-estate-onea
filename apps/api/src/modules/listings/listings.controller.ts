import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { BulkListingsDto, CreateListingDto, ListingDto, ListListingsQuery, RejectDto } from './listings.dto.js';
import { ListingsService } from './listings.service.js';

@Controller('listings')
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  @RequirePermission('listings.read')
  list(@CurrentActor() actor: Actor, @Query() q: ListListingsQuery) {
    return this.listings.list(actor, q);
  }

  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('listings.update')
  bulk(@CurrentActor() actor: Actor, @Body() dto: BulkListingsDto) {
    return this.listings.bulk(actor, dto);
  }

  @Get(':id')
  @RequirePermission('listings.read')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.get(actor, id);
  }

  @Post()
  @RequirePermission('listings.create')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateListingDto) {
    return this.listings.create(actor, dto);
  }

  @Patch(':id')
  @RequirePermission('listings.update')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ListingDto) {
    return this.listings.update(actor, id, dto);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission('listings.update')
  submit(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.submit(actor, id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission('listings.approve')
  approve(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.approve(actor, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermission('listings.approve')
  reject(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectDto) {
    return this.listings.reject(actor, id, dto.reason);
  }

  @Post(':id/confirm')
  @HttpCode(200)
  @RequirePermission('listings.update')
  confirm(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.confirm(actor, id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermission('listings.update')
  archive(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.archive(actor, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermission('listings.update')
  restore(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.restore(actor, id);
  }

  @Post(':id/duplicate')
  @RequirePermission('listings.create')
  duplicate(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.duplicate(actor, id);
  }

  @Delete(':id')
  @RequirePermission('listings.update')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.remove(actor, id);
  }
}
