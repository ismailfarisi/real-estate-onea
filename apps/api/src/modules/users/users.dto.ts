import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { LIMITS, ROLES, type Role } from '@re/shared';
import { IsAfter, IsPhone, LowerCase } from '../../common/validation.js';

/** At least 10 characters with a letter and a digit. */
export const Password = () => (target: object, key: string) => {
  IsString()(target, key);
  Length(LIMITS.password.min, LIMITS.password.max, { message: `password must be ${LIMITS.password.min} to ${LIMITS.password.max} characters` })(target, key);
  Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'password must contain at least one letter and one digit' })(target, key);
};
/** Dubai broker registration numbers are digits, sometimes with letters. */
const Brn = () => Matches(/^[A-Za-z0-9\-]{3,40}$/, { message: 'BRN must be 3 to 40 letters or digits' });

export class CreateUserDto {
  @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email: string;
  @IsString() @Length(1, LIMITS.personName) name: string;
  @IsIn(ROLES) role: Role;
  /** Leave out to email them an invitation link where they choose their own. */
  @IsOptional() @Password() password?: string;
  /** When a password is given: make them choose their own at first sign-in (default true). */
  @IsOptional() @IsBoolean() mustChangePassword?: boolean;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @Brn() brn?: string;
}

export class UpdateUserDto {
  @IsOptional() @IsString() @Length(1, LIMITS.personName) name?: string;
  @IsOptional() @IsIn(ROLES) role?: Role;
  @IsOptional() @IsPhone() phone?: string;
  /** null takes them out of their team. */
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsUUID() teamId?: string | null;
  @IsOptional() @Brn() brn?: string;
  @IsOptional() @Password() password?: string;
  /** With a new password: make them choose their own at next sign-in (default true). */
  @IsOptional() @IsBoolean() mustChangePassword?: boolean;
}

export class BlockDto {
  @IsBoolean() blocked: boolean;
}

export class ProfileDto {
  @IsOptional() @IsString() @MaxLength(4000) bio?: string;
  @IsOptional() @Matches(/^(https?:\/\/[^\s<>"']+|\/[^\s<>"']+)$/, { message: 'photoUrl must be a web address starting with https://' }) @MaxLength(500) photoUrl?: string;
  @IsOptional() @IsBoolean() publicProfile?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(2, 40, { each: true }) languages?: string[];
}

export class TerminateDto {
  /** Give everything to this agent. Without it the brokerage's setting decides. */
  @IsOptional() @IsUUID() reassignToAgentId?: string;
  @IsOptional() @IsIn(['team_leader', 'round_robin', 'pool']) strategy?: 'team_leader' | 'round_robin' | 'pool';
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class LeaveDto {
  @IsDateString() startsAt: string;
  @IsDateString() @IsAfter('startsAt', { message: 'the leave must end after it starts' }) endsAt: string;
  @IsOptional() @IsIn(['keep', 'team_leader', 'round_robin']) strategy?: 'keep' | 'team_leader' | 'round_robin';
  @IsOptional() @IsUUID() coverAgentId?: string;
}

export class TeamDto {
  @IsString() @Length(1, 120) name: string;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsUUID() leaderId?: string | null;
}

export class AreaDto {
  @IsString() @Length(1, 160) name: string;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsUUID() teamId?: string | null;
}

export class ListUsersQuery {
  @IsOptional() @IsIn(ROLES) role?: Role;
  @IsOptional() @IsUUID() teamId?: string;
  @IsOptional() @IsIn(['active', 'on_leave', 'terminated']) status?: string;
  @IsOptional() @Type(() => String) @IsString() @MaxLength(100) q?: string;
}
