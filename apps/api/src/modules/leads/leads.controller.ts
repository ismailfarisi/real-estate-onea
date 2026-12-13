import { Body, Controller, Delete, NotFoundException, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { and, eq, max } from 'drizzle-orm';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { leads, leadStages } from '../../database/schema.js';
import { ActivityDto, AssignDto, BoardQuery, BulkLeadsDto, BulkReassignDto, CreateLeadDto, FollowUpDto, ImportLeadsDto, ListLeadsQuery, StageChangeDto, StageDto, UpdateLeadDto } from './leads.dto.js';
import { LeadsService } from './leads.service.js';

@Controller('leads')
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  @RequirePermission('leads.read')
  list(@CurrentActor() actor: Actor, @Query() q: ListLeadsQuery) {
    return this.leads.list(actor, q);
  }

  /** The board: a column per stage with its total and most recently worked leads. */
  @Get('board')
  @RequirePermission('leads.read')
  board(@CurrentActor() actor: Actor, @Query() q: BoardQuery) {
    return this.leads.board(actor, q);
  }

  /** One change to many leads at once: reassign, change stage or return to the pool. */
  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('leads.update')
  bulk(@CurrentActor() actor: Actor, @Body() dto: BulkLeadsDto) {
    return this.leads.bulk(actor, dto);
  }

  @Post()
  @RequirePermission('leads.create')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateLeadDto) {
    return this.leads.create({ actor, tenantId: actor.tenantId }, dto);
  }

  @Post('import')
  @RequirePermission('leads.import')
  import(@CurrentActor() actor: Actor, @Body() dto: ImportLeadsDto) {
    return this.leads.import(actor, dto);
  }

  @Post('reassign-all')
  @RequirePermission('leads.assign')
  bulkReassign(@CurrentActor() actor: Actor, @Body() dto: BulkReassignDto) {
    return this.leads.bulkReassign(actor, dto.fromAgentId, dto.toAgentId);
  }

  @Get(':id')
  @RequirePermission('leads.read')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.get(actor, id);
  }

  @Patch(':id')
  @RequirePermission('leads.update')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateLeadDto) {
    return this.leads.update(actor, id, dto);
  }

  @Delete(':id')
  @RequirePermission('leads.delete')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.remove(actor, id);
  }

  @Post(':id/stage')
  @HttpCode(200)
  @RequirePermission('leads.update')
  stage(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StageChangeDto) {
    return this.leads.changeStage(actor, id, dto.stageId, dto.note);
  }

  @Post(':id/activities')
  @RequirePermission('leads.update')
  activity(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ActivityDto) {
    return this.leads.addActivity(actor, id, dto.type, dto.body);
  }

  @Put(':id/follow-up')
  @RequirePermission('leads.update')
  setFollowUp(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: FollowUpDto) {
    return this.leads.setFollowUp(actor, id, dto.at, dto.note);
  }

  /** Done with the reminder. */
  @Delete(':id/follow-up')
  @RequirePermission('leads.update')
  clearFollowUp(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.leads.clearFollowUp(actor, id);
  }

  @Post(':id/assign')
  @HttpCode(200)
  @RequirePermission('leads.assign')
  assign(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto) {
    return this.leads.assign(actor, id, dto.agentId, dto.reason);
  }
}

/** Brokerage-defined pipeline stages. Each is tagged open / won / lost so reports keep working. */
@Controller('lead-stages')
export class LeadStagesController {
  constructor(
    private readonly leads: LeadsService,
    @InjectDb() private readonly db: Db,
  ) {}

  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.leads.stages(actor.tenantId);
  }

  @Post()
  @RequirePermission('settings.manage')
  async create(@CurrentActor() actor: Actor, @Body() dto: StageDto) {
    const [{ last }] = await this.db.select({ last: max(leadStages.position) }).from(leadStages).where(eq(leadStages.tenantId, actor.tenantId));
    const [row] = await this.db.insert(leadStages).values({ tenantId: actor.tenantId, name: dto.name, category: dto.category, position: dto.position ?? (last ?? 0) + 1 }).returning();
    return row;
  }

  @Patch(':id')
  @RequirePermission('settings.manage')
  async update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StageDto) {
    const [row] = await this.db.update(leadStages).set({ name: dto.name, category: dto.category, position: dto.position }).where(and(eq(leadStages.id, id), eq(leadStages.tenantId, actor.tenantId))).returning();
    return row;
  }

  /** Stages in use are archived (hidden) rather than deleted so history keeps its meaning. */
  @Delete(':id')
  @RequirePermission('settings.manage')
  async remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const [used] = await this.db.select({ id: leads.id }).from(leads).where(and(eq(leads.tenantId, actor.tenantId), eq(leads.stageId, id))).limit(1);
    if (used) {
      await this.db.update(leadStages).set({ archived: true }).where(and(eq(leadStages.id, id), eq(leadStages.tenantId, actor.tenantId)));
      return { archived: true };
    }
    const removed = await this.db.delete(leadStages).where(and(eq(leadStages.id, id), eq(leadStages.tenantId, actor.tenantId))).returning({ id: leadStages.id });
    if (!removed.length) throw new NotFoundException('Unknown stage');
    return { deleted: true };
  }
}
