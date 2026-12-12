import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, MinLength } from 'class-validator';
import { ROLES, type Role } from '@re/shared';

export class CreateUserDto {
  @IsEmail() email: string;
  @IsString() @Length(1, 160) name: string;
  @IsIn(ROLES) role: Role;
  @IsString() @MinLength(10) password: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsString() @MaxLength(40) brn?: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @Length(1, 160) name?: string;
  @IsOptional() @IsIn(ROLES) role?: Role;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsUUID() teamId?: string | null;
  @IsOptional() @IsString() @MaxLength(40) brn?: string;
  @IsOptional() @IsString() @MinLength(10) password?: string;
}

export class ProfileDto {
  @IsOptional() @IsString() @MaxLength(4000) bio?: string;
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
  @IsOptional() @IsBoolean() publicProfile?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) languages?: string[];
}

export class TerminateDto {
  /** Give everything to this agent. Without it the brokerage's setting decides. */
  @IsOptional() @IsUUID() reassignToAgentId?: string;
  @IsOptional() @IsIn(['team_leader', 'round_robin', 'pool']) strategy?: 'team_leader' | 'round_robin' | 'pool';
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class LeaveDto {
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsOptional() @IsIn(['keep', 'team_leader', 'round_robin']) strategy?: 'keep' | 'team_leader' | 'round_robin';
  @IsOptional() @IsUUID() coverAgentId?: string;
}

export class TeamDto {
  @IsString() @Length(1, 120) name: string;
  @IsOptional() @IsUUID() leaderId?: string | null;
}

export class AreaDto {
  @IsString() @Length(1, 160) name: string;
  @IsOptional() @IsUUID() teamId?: string | null;
}

export class ListUsersQuery {
  @IsOptional() @IsIn(ROLES) role?: Role;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsIn(['active', 'on_leave', 'terminated']) status?: string;
  @IsOptional() @Type(() => String) @IsString() q?: string;
}
