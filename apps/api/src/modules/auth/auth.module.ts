import { Body, Controller, Get, HttpCode, Injectable, Module, Post, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { ROLE_GRANTS } from '@re/shared';
import bcrypt from 'bcryptjs';
import { IsEmail, IsString, Length } from 'class-validator';
import { and, eq } from 'drizzle-orm';
import type { Actor, JwtPayload } from '../../common/actor.js';
import { CurrentActor, Public } from '../../common/decorators.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { tenants, users } from '../../database/schema.js';

class LoginDto {
  /** Brokerage slug, e.g. "demo". */
  @IsString() @Length(1, 80) tenant: string;
  @IsEmail() email: string;
  @IsString() @Length(1, 200) password: string;
}

// Compared against when the email is unknown, so response time doesn't reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

@Injectable()
export class AuthService {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const [row] = await this.db
      .select({ user: users, tenantName: tenants.name })
      .from(users)
      .innerJoin(tenants, eq(users.tenantId, tenants.id))
      .where(and(eq(tenants.slug, dto.tenant.trim().toLowerCase()), eq(users.email, dto.email.trim().toLowerCase())))
      .limit(1);
    const ok = await bcrypt.compare(dto.password, row?.user.passwordHash ?? DUMMY_HASH);
    if (!row || !ok || row.user.status === 'terminated') throw new UnauthorizedException('Wrong brokerage, email or password');
    const u = row.user;
    const payload: JwtPayload = { sub: u.id, tid: u.tenantId, role: u.role, tv: u.tokenVersion };
    return {
      token: await this.jwt.signAsync(payload),
      user: { id: u.id, name: u.name, email: u.email, role: u.role, teamId: u.teamId, tenantId: u.tenantId, tenantName: row.tenantName },
      grants: ROLE_GRANTS[u.role],
    };
  }
}

@Controller('auth')
class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Get('me')
  me(@CurrentActor() actor: Actor) {
    return { user: actor, grants: ROLE_GRANTS[actor.role] };
  }
}

@Module({ controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
