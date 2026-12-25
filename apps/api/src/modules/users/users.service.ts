import { contains } from '../../common/search.js';
import { dropTranslations } from '../translations/translations.service.js';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { and, asc, eq, ilike, inArray, ne, or, sql, type SQL } from 'drizzle-orm';
import { AccessService } from '../../common/access.service.js';
import type { Actor } from '../../common/actor.js';
import { AuditService } from '../../common/audit.service.js';
import { AccountsService } from '../auth/accounts.service.js';
import { slugify } from '../../common/util.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { areas, leads, listings, teams, users } from '../../database/schema.js';
import type { AreaDto, CreateUserDto, ListUsersQuery, ProfileDto, TeamDto, UpdateUserDto } from './users.dto.js';

export const publicUserColumns = {
  id: users.id, email: users.email, name: users.name, phone: users.phone, role: users.role, teamId: users.teamId,
  status: users.status, leaveStartsAt: users.leaveStartsAt, leaveEndsAt: users.leaveEndsAt, terminatedAt: users.terminatedAt,
  brn: users.brn, languages: users.languages, photoUrl: users.photoUrl, bio: users.bio, publicProfile: users.publicProfile, slug: users.slug,
  lastAssignedAt: users.lastAssignedAt, createdAt: users.createdAt,
  lastLoginAt: users.lastLoginAt, passwordChangedAt: users.passwordChangedAt, mustChangePassword: users.mustChangePassword,
  signInBlocked: users.signInBlocked, lockedUntil: users.lockedUntil,
};

@Injectable()
export class UsersService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly accounts: AccountsService,
  ) {}

  async list(actor: Actor, q: ListUsersQuery) {
    const filter = await this.access.filter(actor, 'users.read');
    const where: (SQL | undefined)[] = [eq(users.tenantId, actor.tenantId), this.access.where(filter, users.id)];
    if (q.role) where.push(eq(users.role, q.role));
    if (q.teamId) where.push(eq(users.teamId, q.teamId));
    if (q.status) where.push(sql`${users.status} = ${q.status}`);
    if (q.q) where.push(or(ilike(users.name, contains(q.q)), ilike(users.email, contains(q.q))));
    return this.db.select(publicUserColumns).from(users).where(and(...where)).orderBy(asc(users.name));
  }

  /** Names and ids of everyone who can hold leads, for "assign to" pickers. */
  agentsDirectory(tenantId: string) {
    return this.db
      .select({ id: users.id, name: users.name, role: users.role, teamId: users.teamId, status: users.status })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), inArray(users.role, ['agent', 'team_leader']), ne(users.status, 'terminated')))
      .orderBy(asc(users.name));
  }

  async get(actor: Actor, id: string) {
    await this.access.assertOwner(actor, 'users.read', id);
    const [u] = await this.db.select(publicUserColumns).from(users).where(and(eq(users.id, id), eq(users.tenantId, actor.tenantId)));
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  async create(actor: Actor, dto: CreateUserDto) {
    this.guardOwnerRole(actor, dto.role);
    const email = dto.email.trim().toLowerCase();
    const [exists] = await this.db.select({ id: users.id }).from(users).where(and(eq(users.tenantId, actor.tenantId), eq(users.email, email)));
    if (exists) throw new ConflictException('Someone with that email already exists');
    if (dto.teamId) await this.assertTeam(actor.tenantId, dto.teamId);
    const invite = !dto.password;
    const [u] = await this.db
      .insert(users)
      .values({
        tenantId: actor.tenantId, email, name: dto.name, role: dto.role, phone: dto.phone, teamId: dto.teamId, brn: dto.brn, slug: slugify(dto.name),
        passwordHash: dto.password ? await bcrypt.hash(dto.password, 12) : await this.accounts.unusablePasswordHash(),
        mustChangePassword: dto.password ? (dto.mustChangePassword ?? true) : false,
      })
      .returning(publicUserColumns);
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.created', entity: 'user', entityId: u.id, data: { role: u.role, invited: invite } });
    if (invite) {
      await this.accounts.sendLink(await this.loadRaw(actor.tenantId, u.id), 'invite', { byAdmin: actor.name });
      await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.invited', entity: 'user', entityId: u.id });
    }
    return { ...u, invited: invite };
  }

  async update(actor: Actor, id: string, dto: UpdateUserDto) {
    const target = await this.loadRaw(actor.tenantId, id);
    this.guardTarget(actor, target);
    if (dto.role) this.guardOwnerRole(actor, dto.role);
    if (dto.teamId) await this.assertTeam(actor.tenantId, dto.teamId);
    const { password, mustChangePassword, ...rest } = dto;
    const changes: Partial<typeof users.$inferInsert> = { ...rest, updatedAt: new Date() };
    if (dto.role && dto.role !== target.role) changes.tokenVersion = target.tokenVersion + 1;
    const u = await this.db.transaction(async (tx) => {
      const [row] = await tx.update(users).set(changes).where(eq(users.id, id)).returning(publicUserColumns);
      // Changing someone else's password signs them out everywhere; they choose their own next time.
      if (password) await this.accounts.setPassword(target, password, { mustChange: id !== actor.id && (mustChangePassword ?? true) }, tx);
      return row;
    });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.updated', entity: 'user', entityId: id, data: { fields: Object.keys(rest), passwordChanged: !!password } });
    if (password) await this.accounts.notifyPasswordChanged(target, 'set_by_admin');
    return password ? this.get(actor, id) : u;
  }

  // ─── Access (People page) ──────────────────────────────────────────────

  /** Emails an invitation link (again) so they can choose their own password. */
  async invite(actor: Actor, id: string) {
    const target = await this.loadForAccess(actor, id);
    if (target.lastLoginAt) throw new BadRequestException(`${target.name} has already signed in. Send a password reset link instead.`);
    await this.accounts.sendLink(target, 'invite', { byAdmin: actor.name });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.invited', entity: 'user', entityId: id });
    return { ok: true, sentTo: target.email };
  }

  /** Emails them a link to choose a new password. Their current password keeps working until they do. */
  async sendReset(actor: Actor, id: string) {
    const target = await this.loadForAccess(actor, id);
    await this.accounts.sendLink(target, 'reset', { byAdmin: actor.name });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.reset_link_sent', entity: 'user', entityId: id });
    return { ok: true, sentTo: target.email };
  }

  async signOutEverywhere(actor: Actor, id: string) {
    const target = await this.loadRaw(actor.tenantId, id);
    this.guardTarget(actor, target);
    const ended = await this.accounts.signOutEverywhere(id);
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.signed_out_everywhere', entity: 'user', entityId: id, data: { ended } });
    return { ok: true, ended };
  }

  /** Stops (or lets again) someone signing in, without terminating them or moving their work. */
  async setBlocked(actor: Actor, id: string, blocked: boolean) {
    const target = await this.loadRaw(actor.tenantId, id);
    this.guardTarget(actor, target);
    if (id === actor.id) throw new BadRequestException("You can't block your own sign-in");
    await this.db.transaction(async (tx) => {
      await tx.update(users).set({ signInBlocked: blocked, updatedAt: new Date() }).where(eq(users.id, id));
      if (blocked) await this.accounts.signOutEverywhere(id, tx);
    });
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: blocked ? 'user.sign_in_blocked' : 'user.sign_in_unblocked', entity: 'user', entityId: id });
    return this.get(actor, id);
  }

  /** Lifts a lock-out after too many wrong passwords. */
  async unlock(actor: Actor, id: string) {
    const target = await this.loadRaw(actor.tenantId, id);
    this.guardTarget(actor, target);
    await this.db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, id));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'user.unlocked', entity: 'user', entityId: id });
    return this.get(actor, id);
  }

  private async loadForAccess(actor: Actor, id: string) {
    const target = await this.loadRaw(actor.tenantId, id);
    this.guardTarget(actor, target);
    if (target.status === 'terminated') throw new BadRequestException(`${target.name} no longer works here, so they can't sign in`);
    if (target.signInBlocked) throw new BadRequestException(`${target.name}'s sign-in is blocked. Unblock it first.`);
    if ((await this.accounts.recentLinks(id, 'reset')) + (await this.accounts.recentLinks(id, 'invite')) >= 5) {
      throw new BadRequestException('Several links went to them in the last hour. Ask them to check their inbox and spam folder first.');
    }
    return target;
  }

  private guardTarget(actor: Actor, target: { role: string }) {
    if (target.role === 'owner' && actor.role !== 'owner') throw new ForbiddenException('Only the owner can change the owner');
  }

  async updateProfile(actor: Actor, id: string, dto: ProfileDto) {
    await this.loadRaw(actor.tenantId, id);
    const [u] = await this.db.update(users).set({ ...dto, updatedAt: new Date() }).where(and(eq(users.id, id), eq(users.tenantId, actor.tenantId))).returning(publicUserColumns);
    return u;
  }

  async loadRaw(tenantId: string, id: string) {
    const [u] = await this.db.select().from(users).where(and(eq(users.id, id), eq(users.tenantId, tenantId)));
    if (!u) throw new NotFoundException('User not found');
    return u;
  }

  // ─── Teams & areas ─────────────────────────────────────────────────────

  async teams(tenantId: string) {
    const rows = await this.db.select().from(teams).where(eq(teams.tenantId, tenantId)).orderBy(asc(teams.name));
    const counts = await this.db
      .select({ teamId: users.teamId, n: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.tenantId, tenantId), ne(users.status, 'terminated')))
      .groupBy(users.teamId);
    return rows.map((t) => ({ ...t, members: counts.find((c) => c.teamId === t.id)?.n ?? 0 }));
  }

  async saveTeam(actor: Actor, dto: TeamDto, id?: string) {
    if (dto.leaderId) {
      const leader = await this.loadRaw(actor.tenantId, dto.leaderId);
      if (!['team_leader', 'admin', 'owner'].includes(leader.role)) throw new BadRequestException('The team leader must have the team leader role');
    }
    if (id) {
      const [t] = await this.db.update(teams).set(dto).where(and(eq(teams.id, id), eq(teams.tenantId, actor.tenantId))).returning();
      if (!t) throw new NotFoundException();
      return t;
    }
    const [t] = await this.db.insert(teams).values({ ...dto, tenantId: actor.tenantId }).returning();
    return t;
  }

  areas(tenantId: string) {
    return this.db.select().from(areas).where(eq(areas.tenantId, tenantId)).orderBy(asc(areas.name));
  }

  async saveArea(actor: Actor, dto: AreaDto, id?: string) {
    if (dto.teamId) await this.assertTeam(actor.tenantId, dto.teamId);
    if (id) {
      const [a] = await this.db.update(areas).set({ ...dto, slug: slugify(dto.name) }).where(and(eq(areas.id, id), eq(areas.tenantId, actor.tenantId))).returning();
      if (!a) throw new NotFoundException();
      return a;
    }
    const [a] = await this.db.insert(areas).values({ ...dto, slug: slugify(dto.name), tenantId: actor.tenantId }).returning();
    return a;
  }

  /** Deletes a team with no active members and no areas routed to it. */
  async removeTeam(actor: Actor, id: string) {
    const [team] = await this.db.select().from(teams).where(and(eq(teams.id, id), eq(teams.tenantId, actor.tenantId)));
    if (!team) throw new NotFoundException('Team not found');
    const [[{ members }], [{ routed }]] = await Promise.all([
      this.db.select({ members: sql<number>`count(*)::int` }).from(users).where(and(eq(users.tenantId, actor.tenantId), eq(users.teamId, id), ne(users.status, 'terminated'))),
      this.db.select({ routed: sql<number>`count(*)::int` }).from(areas).where(and(eq(areas.tenantId, actor.tenantId), eq(areas.teamId, id))),
    ]);
    if (members) throw new BadRequestException(`Move this team's ${members} ${members === 1 ? 'person' : 'people'} to another team first`);
    if (routed) throw new BadRequestException(`Route this team's ${routed} ${routed === 1 ? 'area' : 'areas'} to another team first`);
    await this.db.delete(teams).where(and(eq(teams.id, id), eq(teams.tenantId, actor.tenantId)));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'team.deleted', entity: 'team', entityId: id, data: { name: team.name } });
    return { deleted: true };
  }

  /** Deletes an area that no listing or lead uses (so routing and search history stay whole). */
  async removeArea(actor: Actor, id: string) {
    const [area] = await this.db.select().from(areas).where(and(eq(areas.id, id), eq(areas.tenantId, actor.tenantId)));
    if (!area) throw new NotFoundException('Area not found');
    const [[{ l }], [{ d }]] = await Promise.all([
      this.db.select({ l: sql<number>`count(*)::int` }).from(listings).where(and(eq(listings.tenantId, actor.tenantId), eq(listings.areaId, id))),
      this.db.select({ d: sql<number>`count(*)::int` }).from(leads).where(and(eq(leads.tenantId, actor.tenantId), eq(leads.areaId, id))),
    ]);
    if (l || d) throw new BadRequestException(`${l} ${l === 1 ? 'listing' : 'listings'} and ${d} ${d === 1 ? 'lead' : 'leads'} use this area, so it can't be deleted`);
    await dropTranslations(this.db, actor.tenantId, 'area', id);
    await this.db.delete(areas).where(and(eq(areas.id, id), eq(areas.tenantId, actor.tenantId)));
    await this.audit.record({ tenantId: actor.tenantId, actorId: actor.id, action: 'area.deleted', entity: 'area', entityId: id, data: { name: area.name } });
    return { deleted: true };
  }

  private async assertTeam(tenantId: string, teamId: string) {
    const [t] = await this.db.select({ id: teams.id }).from(teams).where(and(eq(teams.id, teamId), eq(teams.tenantId, tenantId)));
    if (!t) throw new BadRequestException('Unknown team');
  }

  private guardOwnerRole(actor: Actor, role: string) {
    if (role === 'owner' && actor.role !== 'owner') throw new ForbiddenException('Only the owner can create or promote an owner');
  }
}
