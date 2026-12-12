import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { ACTIVITY_TYPES, LEAD_SOURCES, LEAD_STAGE_CATEGORIES, LIMITS, PURPOSES } from '@re/shared';
import { IsPhone, LowerCase, NotLessThan, OneOf } from '../../common/validation.js';

const Budget = () => (target: object, key: string) => {
  IsNumber({ allowNaN: false, allowInfinity: false })(target, key);
  Min(0)(target, key);
  Max(LIMITS.price)(target, key);
};
const Tags = () => (target: object, key: string) => {
  IsArray()(target, key);
  ArrayMaxSize(LIMITS.tags)(target, key);
  IsString({ each: true })(target, key);
  Length(1, LIMITS.tagLength, { each: true })(target, key);
};

export class CreateLeadDto {
  @IsString() @Length(1, LIMITS.personName) name: string;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email?: string;
  @IsOptional() @IsPhone() phone?: string;
  /** Not a field to send: reports when neither a phone nor an email was given. */
  @OneOf(['phone', 'email'], { message: 'give a phone number or an email so the agent can reach them' }) contact?: never;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.shortText) sourceDetail?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @Budget() budgetMin?: number;
  @IsOptional() @Budget() @NotLessThan('budgetMin') budgetMax?: number;
  @IsOptional() @IsString() @MaxLength(LIMITS.message) message?: string;
  @IsOptional() @IsUUID() listingId?: string;
  @IsOptional() @IsUUID() areaId?: string;
  /** Assign straight to this agent (needs leads.assign). */
  @IsOptional() @IsUUID() assignToAgentId?: string;
  @IsOptional() @Tags() tags?: string[];
}

export class UpdateLeadDto {
  @IsOptional() @IsString() @Length(1, LIMITS.personName) name?: string;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() email?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @Budget() budgetMin?: number;
  @IsOptional() @Budget() @NotLessThan('budgetMin') budgetMax?: number;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @Tags() tags?: string[];
}

export class ListLeadsQuery {
  @IsOptional() @IsUUID() stageId?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
  @IsOptional() @IsIn(LEAD_STAGE_CATEGORIES) category?: 'open' | 'won' | 'lost';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['true', 'false']) overdue?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

export class StageChangeDto {
  @IsUUID() stageId: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.note) note?: string;
}

export class ActivityDto {
  @IsIn(ACTIVITY_TYPES.filter((t) => ['note', 'call', 'whatsapp', 'email', 'meeting', 'viewing'].includes(t)))
  type: 'note' | 'call' | 'whatsapp' | 'email' | 'meeting' | 'viewing';
  @IsOptional() @IsString() @MaxLength(LIMITS.message) body?: string;
}

export class AssignDto {
  @IsUUID() agentId: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class BulkReassignDto {
  @IsUUID() fromAgentId: string;
  @IsUUID() toAgentId: string;
}

/**
 * Bulk data is messy, so a bad row doesn't sink the whole file: rows with no usable phone or email
 * are skipped and counted (see LeadsService.import). Lengths and types are still enforced.
 */
export class ImportLeadRow {
  @IsString() @Length(1, LIMITS.personName) name: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.email) email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @IsString() @MaxLength(LIMITS.message) message?: string;
}

export class ImportLeadsDto {
  @IsArray() @ArrayMaxSize(20000) @ValidateNested({ each: true }) @Type(() => ImportLeadRow) rows: ImportLeadRow[];
  @IsOptional() @IsString() @MaxLength(LIMITS.shortText) sourceDetail?: string;
}

export class StageDto {
  @IsString() @Length(1, 80) name: string;
  @IsIn(LEAD_STAGE_CATEGORIES) category: 'open' | 'won' | 'lost';
  @IsOptional() @IsInt() @Min(0) @Max(1000) position?: number;
}
