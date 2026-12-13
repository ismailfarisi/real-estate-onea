import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq, exists, inArray, sql } from 'drizzle-orm';
import { allows } from '../../common/access.js';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { toNumber } from '../../common/util.js';
import { InjectDb, type Db, type DbOrTx } from '../../database/database.module.js';
import { deals, dealSplits, leads, leadStages, listings, users } from '../../database/schema.js';
import { LeadsService } from '../leads/leads.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { computeSplits, suggestedCommission } from './commission.js';
import type { CreateDealDto, SplitDto, UpdateDealDto } from './deals.dto.js';

@Injectable()
export class DealsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly settings: SettingsService,
    private readonly leadsService: LeadsService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: Actor, status?: string) {
    const filter = await this.access.filter(actor, 'deals.read');
    // A deal is visible when any agent on its split is in your scope.
    const scoped =
      filter.kind === 'all'
        ? undefined
        : exists(this.db.select({ x: sql`1` }).from(dealSplits).where(and(eq(dealSplits.dealId, deals.id), this.access.where(filter, dealSplits.agentId))));
    const rows = await this.db
      .select({ deal: deals, leadName: leads.name, listingRef: listings.reference })
      .from(deals)
      .leftJoin(leads, eq(deals.leadId, leads.id))
      .leftJoin(listings, eq(deals.listingId, listings.id))
      .where(and(eq(deals.tenantId, actor.tenantId), scoped, status ? sql`${deals.status} = ${status}` : undefined))
      .orderBy(desc(deals.createdAt))
      .limit(500);
    const splits = rows.length
      ? await this.db
          .select({ split: dealSplits, agentName: users.name })
          .from(dealSplits)
          .innerJoin(users, eq(dealSplits.agentId, users.id))
          .where(inArray(dealSplits.dealId, rows.map((r) => r.deal.id)))
      : [];
    return rows.map((r) => ({ ...r.deal, leadName: r.leadName, listingRef: r.listingRef, splits: splits.filter((s) => s.split.dealId === r.deal.id).map((s) => ({ ...s.split, agentName: s.agentName })) }));
  }

  async get(actor: Actor, id: string) {
    const deal = await this.load(this.db, actor.tenantId, id);
    const splits = await this.db.select({ split: dealSplits, agentName: users.name }).from(dealSplits).innerJoin(users, eq(dealSplits.agentId, users.id)).where(eq(dealSplits.dealId, id));
    const filter = await this.access.filter(actor, 'deals.read');
    if (!splits.some((s) => allows(filter, s.split.agentId))) throw new ForbiddenException();
    return { ...deal, splits: splits.map((s) => ({ ...s.split, agentName: s.agentName })) };
  }

  /** Records a won deal: moves the lead to the won stage and sets up the commission split. */
  async create(actor: Actor, dto: CreateDealDto) {
    const settings = await this.settings.get(actor.tenantId);
    return this.db.transaction(async (tx) => {
      let defaultAgent: string | null = null;
      if (dto.leadId) {
        const lead = await this.leadsService.load(tx, actor.tenantId, dto.leadId, true);
        await this.access.assertOwner(actor, 'deals.manage', lead.assignedAgentId);
        defaultAgent = lead.assignedAgentId;
        // A lead already moved to a won stage (on the board, say) stays where it is.
        const [current] = await tx.select({ category: leadStages.category }).from(leadStages).where(eq(leadStages.id, lead.stageId));
        if (current?.category !== 'won') {
          const won = await this.leadsService.defaultStage(tx, actor.tenantId, 'won');
          await tx.update(leads).set({ stageId: won.id, updatedAt: new Date(), responseDueAt: null, followUpAt: null, followUpNote: null }).where(eq(leads.id, lead.id));
          await this.leadsService.activity(tx, lead.id, actor.tenantId, actor.id, 'stage_change', 'Deal created', { to: won.id, category: 'won' });
        }
      }
      if (dto.listingId) {
        const [l] = await tx.select({ agentId: listings.agentId }).from(listings).where(and(eq(listings.id, dto.listingId), eq(listings.tenantId, actor.tenantId)));
        if (!l) throw new BadRequestException('Unknown listing');
        defaultAgent ??= l.agentId;
      }
      const splitsIn: SplitDto[] = dto.splits ?? (defaultAgent ? [{ agentId: defaultAgent, sharePercent: 100 }] : []);
      if (!splitsIn.length) throw new BadRequestException('Say which agent(s) closed this deal');
      const filter = await this.access.filter(actor, 'deals.manage');
      if (filter.kind !== 'all' && !splitsIn.some((s) => allows(filter, s.agentId))) throw new ForbiddenException('At least one agent on the deal must be in your team');

      const commissionTotal = dto.commissionTotal ?? suggestedCommission(dto.purpose, dto.value);
      const [deal] = await tx
        .insert(deals)
        .values({
          tenantId: actor.tenantId, leadId: dto.leadId, listingId: dto.listingId, purpose: dto.purpose, value: dto.value.toString(), commissionTotal: commissionTotal.toString(),
          agreement: dto.agreement ?? {}, expectedCloseAt: dto.expectedCloseAt ? new Date(dto.expectedCloseAt) : null, createdById: actor.id,
        })
        .returning();
      await this.writeSplits(tx, actor.tenantId, deal.id, commissionTotal, splitsIn, settings.commission.defaultAgentSharePercent);
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'deal.created', entity: 'deal', entityId: deal.id, data: { value: dto.value, commissionTotal } }, tx);
      return deal;
    });
  }

  async update(actor: Actor, id: string, dto: UpdateDealDto) {
    const current = await this.get(actor, id);
    await this.assertManage(actor, current.splits.map((s) => s.agentId));
    const value = dto.value ?? toNumber(current.value);
    const commission = dto.commissionTotal ?? toNumber(current.commissionTotal);
    if (commission > value) throw new BadRequestException('The commission can\'t be more than the deal value');
    const commissionChanged = dto.commissionTotal !== undefined && dto.commissionTotal !== toNumber(current.commissionTotal);
    if (commissionChanged && current.splits.some((s) => s.payoutStatus !== 'pending')) {
      throw new BadRequestException('Some commission has already been approved or paid, so the total can\'t change now');
    }
    const settings = await this.settings.get(actor.tenantId);
    return this.db.transaction(async (tx) => {
      const [deal] = await tx
        .update(deals)
        .set({
          status: dto.status, value: dto.value?.toString(), commissionTotal: dto.commissionTotal?.toString(), agreement: dto.agreement,
          expectedCloseAt: dto.expectedCloseAt ? new Date(dto.expectedCloseAt) : undefined,
          closedAt: dto.status === 'completed' ? new Date() : undefined, updatedAt: new Date(),
        })
        .where(eq(deals.id, id))
        .returning();
      if (commissionChanged) {
        await this.writeSplits(tx, actor.tenantId, id, commission, current.splits.map((s) => ({ agentId: s.agentId, sharePercent: toNumber(s.sharePercent), agentRatePercent: toNumber(s.agentRatePercent) })), settings.commission.defaultAgentSharePercent);
      }
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'deal.updated', entity: 'deal', entityId: id, data: { ...dto } }, tx);
      return deal;
    });
  }

  /** Re-split commission, e.g. when an agent leaves mid-deal and another finishes it. */
  async setSplits(actor: Actor, id: string, splits: SplitDto[]) {
    const current = await this.get(actor, id);
    await this.assertManage(actor, current.splits.map((s) => s.agentId));
    if (current.splits.some((s) => s.payoutStatus === 'paid')) throw new BadRequestException('Some commission has already been paid; adjust it as a new entry instead');
    const settings = await this.settings.get(actor.tenantId);
    return this.db.transaction(async (tx) => {
      const rows = await this.writeSplits(tx, actor.tenantId, id, toNumber(current.commissionTotal), splits, settings.commission.defaultAgentSharePercent);
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'deal.split_changed', entity: 'deal', entityId: id, data: { before: current.splits.map((s) => ({ agentId: s.agentId, share: s.sharePercent })), after: splits } }, tx);
      return rows;
    });
  }

  async setPayout(actor: Actor, splitId: string, status: 'pending' | 'approved' | 'paid') {
    const [row] = await this.db
      .update(dealSplits)
      .set({ payoutStatus: status, paidAt: status === 'paid' ? new Date() : null })
      .where(and(eq(dealSplits.id, splitId), eq(dealSplits.tenantId, actor.tenantId)))
      .returning();
    if (!row) throw new NotFoundException();
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: `payout.${status}`, entity: 'deal_split', entityId: splitId, data: { amount: row.payoutAmount } });
    return row;
  }

  private async writeSplits(tx: DbOrTx, tenantId: string, dealId: string, commission: number, splits: SplitDto[], defaultRate: number) {
    let computed;
    try {
      computed = computeSplits(commission, splits.map((s) => ({ agentId: s.agentId, sharePercent: s.sharePercent, agentRatePercent: s.agentRatePercent ?? defaultRate })));
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    const agents = await tx.select({ id: users.id }).from(users).where(and(eq(users.tenantId, tenantId), inArray(users.id, computed.map((c) => c.agentId))));
    if (agents.length !== computed.length) throw new BadRequestException('Unknown agent in split');
    await tx.delete(dealSplits).where(eq(dealSplits.dealId, dealId));
    return tx
      .insert(dealSplits)
      .values(computed.map((c) => ({ tenantId, dealId, agentId: c.agentId, sharePercent: c.sharePercent.toString(), agentRatePercent: c.agentRatePercent.toString(), payoutAmount: c.payoutAmount.toString(), note: splits.find((s) => s.agentId === c.agentId)?.note })))
      .returning();
  }

  private async assertManage(actor: Actor, agentIds: string[]) {
    const f = await this.access.filter(actor, 'deals.manage');
    if (!agentIds.some((a) => allows(f, a))) throw new ForbiddenException();
  }

  private async load(tx: DbOrTx, tenantId: string, id: string) {
    const [d] = await tx.select().from(deals).where(and(eq(deals.id, id), eq(deals.tenantId, tenantId)));
    if (!d) throw new NotFoundException('Deal not found');
    return d;
  }
}
