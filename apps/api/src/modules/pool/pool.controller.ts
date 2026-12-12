import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { PoolService } from './pool.service.js';

@Controller('pool')
export class PoolController {
  constructor(private readonly pool: PoolService) {}

  @Get()
  @RequirePermission('pool.claim')
  list(@CurrentActor() actor: Actor, @Query('q') q?: string, @Query('purpose') purpose?: string, @Query('page') p?: string) {
    return this.pool.list(actor, { q, purpose, page: p ? Number(p) : 1 });
  }

  @Post(':id/claim')
  @HttpCode(200)
  @RequirePermission('pool.claim')
  claim(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.pool.claim(actor, id);
  }

  @Post(':id/release')
  @HttpCode(200)
  @RequirePermission('leads.update')
  release(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.pool.release(actor, id);
  }
}
