import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Permission } from '@re/shared';
import { and, eq, inArray, ne } from 'drizzle-orm';
import { InjectDb, type Db } from '../database/database.module.js';
import { teams, users } from '../database/schema.js';
import { agentFilter, allows, type AgentFilter } from './access.js';
import type { Actor } from './actor.js';

/** Turns a role's scope (own / team / all) into a concrete set of agent ids. */
@Injectable()
export class AccessService {
  constructor(@InjectDb() private readonly db: Db) {}

  async ledTeamMemberIds(actor: Actor): Promise<string[]> {
    if (actor.role !== 'team_leader') return [];
    const rows = await this.db
      .select({ id: users.id })
      .from(users)
      .innerJoin(teams, eq(users.teamId, teams.id))
      .where(and(eq(teams.tenantId, actor.tenantId), eq(teams.leaderId, actor.id), ne(users.status, 'terminated')));
    return rows.map((r) => r.id);
  }

  async filter(actor: Actor, permission: Permission): Promise<AgentFilter> {
    return agentFilter({ actorId: actor.id, role: actor.role, ledTeamMemberIds: await this.ledTeamMemberIds(actor) }, permission);
  }

  async assertOwner(actor: Actor, permission: Permission, ownerId: string | null | undefined) {
    const f = await this.filter(actor, permission);
    if (!allows(f, ownerId)) throw new ForbiddenException('This record is outside your access');
    return f;
  }

  /** Drizzle condition for "column belongs to an agent in the filter". */
  where(filter: AgentFilter, column: Parameters<typeof inArray>[0]) {
    if (filter.kind === 'all') return undefined;
    if (filter.kind === 'none') return inArray(column, ['00000000-0000-0000-0000-000000000000']);
    return inArray(column, filter.ids);
  }
}
