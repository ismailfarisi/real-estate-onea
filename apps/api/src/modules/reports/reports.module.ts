import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import type { AgentFilter } from '../../common/access.js';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';

/**
 * Dashboard numbers. Every query goes through the viewer's reports.read scope:
 * an agent sees their own numbers, a team leader sees each of their agents, owners and admins see everyone.
 */
@Injectable()
export class ReportsService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
  ) {}

  async dashboard(actor: Actor, fromIso?: string, toIso?: string) {
    const to = toIso ? new Date(toIso) : new Date();
    const from = fromIso ? new Date(fromIso) : new Date(to.getTime() - 30 * 86_400_000);
    const filter = await this.access.filter(actor, 'reports.read');
    const t = actor.tenantId;
    const leadScope = scopeSql(filter, sql`l.assigned_agent_id`);
    const splitScope = scopeSql(filter, sql`s.agent_id`);
    const listingScope = scopeSql(filter, sql`li.agent_id`);
    const userScope = scopeSql(filter, sql`u.id`);

    const q = async <T>(query: SQL) => (await this.db.execute(query)).rows as T[];

    const [summary] = await q<Record<string, number>>(sql`
      select
        count(*) filter (where l.created_at between ${from} and ${to})::int as new_leads,
        count(*) filter (where l.created_at between ${from} and ${to} and l.first_contacted_at is not null)::int as contacted,
        round(avg(extract(epoch from (l.first_contacted_at - l.assigned_at)) / 60) filter (where l.assigned_at between ${from} and ${to} and l.first_contacted_at is not null))::int as avg_response_minutes,
        count(*) filter (where l.first_contacted_at is null and l.response_due_at < now())::int as overdue_now,
        count(*) filter (where st.category = 'open')::int as open_leads,
        count(*) filter (where st.category = 'won' and l.updated_at between ${from} and ${to})::int as won,
        count(*) filter (where st.category = 'lost' and l.updated_at between ${from} and ${to})::int as lost
      from leads l join lead_stages st on st.id = l.stage_id
      where l.tenant_id = ${t} and l.in_pool = false ${leadScope}`);

    const [pool] = await q<{ pool_size: number }>(sql`select count(*)::int as pool_size from leads where tenant_id = ${t} and in_pool = true`);

    const bySource = await q<{ source: string; leads: number; won: number }>(sql`
      select l.source, count(*)::int as leads, count(*) filter (where st.category = 'won')::int as won
      from leads l join lead_stages st on st.id = l.stage_id
      where l.tenant_id = ${t} and l.created_at between ${from} and ${to} and l.in_pool = false ${leadScope}
      group by l.source order by leads desc`);

    const byStage = await q<{ stage: string; category: string; leads: number }>(sql`
      select st.name as stage, st.category, count(l.id)::int as leads
      from lead_stages st left join leads l on l.stage_id = st.id and l.in_pool = false ${leadScope}
      where st.tenant_id = ${t} and st.archived = false
      group by st.id order by st.position`);

    const trend = await q<{ day: string; leads: number }>(sql`
      select to_char(date_trunc('day', l.created_at at time zone 'Asia/Dubai'), 'YYYY-MM-DD') as day, count(*)::int as leads
      from leads l where l.tenant_id = ${t} and l.created_at between ${from} and ${to} and l.in_pool = false ${leadScope}
      group by 1 order by 1`);

    const [dealsRow] = await q<Record<string, number>>(sql`
      select
        count(distinct d.id) filter (where d.created_at between ${from} and ${to})::int as deals_created,
        count(distinct d.id) filter (where d.status = 'completed' and d.closed_at between ${from} and ${to})::int as deals_closed,
        coalesce(sum(d.value * s.share_percent / 100) filter (where d.status = 'completed' and d.closed_at between ${from} and ${to}), 0)::float as closed_value,
        coalesce(sum(d.commission_total * s.share_percent / 100) filter (where d.status = 'completed' and d.closed_at between ${from} and ${to}), 0)::float as commission_earned,
        coalesce(sum(d.commission_total * s.share_percent / 100) filter (where d.status in ('in_progress','agreement_signed')), 0)::float as pipeline_commission,
        coalesce(sum(s.payout_amount) filter (where s.payout_status <> 'paid' and d.status = 'completed'), 0)::float as payouts_due
      from deals d join deal_splits s on s.deal_id = d.id
      where d.tenant_id = ${t} ${splitScope}`);

    const listingsByStatus = await q<{ status: string; listings: number }>(sql`
      select li.status, count(*)::int as listings from listings li where li.tenant_id = ${t} ${listingScope} group by li.status`);

    const topListings = await q<{ id: string; reference: string; title: string; views: number; enquiries: number }>(sql`
      select li.id, li.reference, li.title, li.views, count(l.id)::int as enquiries
      from listings li left join leads l on l.listing_id = li.id and l.created_at between ${from} and ${to}
      where li.tenant_id = ${t} and li.status = 'published' ${listingScope}
      group by li.id order by enquiries desc, li.views desc limit 10`);

    const leaderboard = await q<Record<string, unknown>>(sql`
      select u.id, u.name, u.status, tm.name as team,
        count(l.id) filter (where l.assigned_at between ${from} and ${to})::int as leads_received,
        count(l.id) filter (where l.assigned_at between ${from} and ${to} and l.first_contacted_at is not null)::int as leads_contacted,
        round(avg(extract(epoch from (l.first_contacted_at - l.assigned_at)) / 60) filter (where l.assigned_at between ${from} and ${to}))::int as avg_response_minutes,
        count(l.id) filter (where st.category = 'won' and l.updated_at between ${from} and ${to})::int as won,
        (select count(*)::int from pool_claims pc where pc.agent_id = u.id and pc.created_at between ${from} and ${to}) as pool_claims,
        (select count(*)::int from listings li2 where li2.agent_id = u.id and li2.status = 'published') as live_listings,
        (select coalesce(sum(d.commission_total * s2.share_percent / 100), 0)::float from deal_splits s2 join deals d on d.id = s2.deal_id
           where s2.agent_id = u.id and d.status = 'completed' and d.closed_at between ${from} and ${to}) as commission_earned
      from users u
      left join teams tm on tm.id = u.team_id
      left join leads l on l.assigned_agent_id = u.id
      left join lead_stages st on st.id = l.stage_id
      where u.tenant_id = ${t} and u.role in ('agent', 'team_leader') and u.status <> 'terminated' ${userScope}
      group by u.id, tm.name
      order by commission_earned desc, won desc, leads_received desc`);

    return {
      period: { from, to },
      scope: filter.kind === 'all' ? 'all' : filter.kind === 'agents' && filter.ids.length > 1 ? 'team' : 'own',
      leads: { ...summary, poolSize: pool.pool_size, bySource, byStage, trend },
      deals: dealsRow,
      listings: { byStatus: listingsByStatus, top: topListings },
      leaderboard,
    };
  }
}

function scopeSql(filter: AgentFilter, column: SQL): SQL {
  if (filter.kind === 'all') return sql``;
  if (filter.kind === 'none') return sql` and false`;
  return sql` and ${column} in (${sql.join(filter.ids.map((id) => sql`${id}::uuid`), sql`, `)})`;
}

@Controller('reports')
class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  @RequirePermission('reports.read')
  dashboard(@CurrentActor() actor: Actor, @Query('from') from?: string, @Query('to') to?: string) {
    return this.reports.dashboard(actor, from, to);
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
