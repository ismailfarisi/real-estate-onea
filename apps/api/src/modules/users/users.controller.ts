import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { Actor } from '../../common/actor.js';
import { CurrentActor, RequirePermission } from '../../common/decorators.js';
import { AgentLifecycleService } from './agent-lifecycle.service.js';
import { AreaDto, CreateUserDto, LeaveDto, ListUsersQuery, ProfileDto, TeamDto, TerminateDto, UpdateUserDto } from './users.dto.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly lifecycle: AgentLifecycleService,
  ) {}

  @Get()
  @RequirePermission('users.read')
  list(@CurrentActor() actor: Actor, @Query() q: ListUsersQuery) {
    return this.users.list(actor, q);
  }

  /** Everyone who can hold leads (for "assign to" pickers). */
  @Get('agents')
  agents(@CurrentActor() actor: Actor) {
    return this.users.agentsDirectory(actor.tenantId);
  }

  @Get(':id')
  @RequirePermission('users.read')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(actor, id);
  }

  @Post()
  @RequirePermission('users.manage')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateUserDto) {
    return this.users.create(actor, dto);
  }

  @Patch(':id')
  @RequirePermission('users.manage')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(actor, id, dto);
  }

  /** Website profile (bio, photo, show on site): marketing and admins. */
  @Patch(':id/profile')
  @RequirePermission('cms.manage')
  profile(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ProfileDto) {
    return this.users.updateProfile(actor, id, dto);
  }

  @Post(':id/terminate')
  @HttpCode(200)
  @RequirePermission('users.manage')
  terminate(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TerminateDto) {
    return this.lifecycle.terminate(actor, id, dto);
  }

  @Post(':id/leave')
  @HttpCode(200)
  @RequirePermission('users.manage')
  leave(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LeaveDto) {
    return this.lifecycle.startLeave(actor, id, dto);
  }

  @Post(':id/return')
  @HttpCode(200)
  @RequirePermission('users.manage')
  back(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.lifecycle.endLeave(actor, actor.tenantId, id);
  }
}

@Controller('teams')
export class TeamsController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.users.teams(actor.tenantId);
  }

  @Post()
  @RequirePermission('teams.manage')
  create(@CurrentActor() actor: Actor, @Body() dto: TeamDto) {
    return this.users.saveTeam(actor, dto);
  }

  @Patch(':id')
  @RequirePermission('teams.manage')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TeamDto) {
    return this.users.saveTeam(actor, dto, id);
  }

  @Delete(':id')
  @RequirePermission('teams.manage')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.removeTeam(actor, id);
  }
}

@Controller('areas')
export class AreasController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@CurrentActor() actor: Actor) {
    return this.users.areas(actor.tenantId);
  }

  @Post()
  @RequirePermission('teams.manage')
  create(@CurrentActor() actor: Actor, @Body() dto: AreaDto) {
    return this.users.saveArea(actor, dto);
  }

  @Patch(':id')
  @RequirePermission('teams.manage')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AreaDto) {
    return this.users.saveArea(actor, dto, id);
  }

  @Delete(':id')
  @RequirePermission('teams.manage')
  remove(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.removeArea(actor, id);
  }
}
