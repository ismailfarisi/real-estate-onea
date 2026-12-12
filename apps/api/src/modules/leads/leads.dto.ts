import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsEmail, IsIn, IsInt, IsISO8601, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { ACTIVITY_TYPES, BULK_LEAD_ACTIONS, FOLLOW_UP_VIEWS, LEAD_SOURCES, LEAD_STAGE_CATEGORIES, LIMITS, PURPOSES, type BulkLeadAction, type FollowUpView } from '@re/shared';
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
  /** Follow-ups missed, due today (Dubai time), or both. */
  @IsOptional() @IsIn(FOLLOW_UP_VIEWS) followUp?: FollowUpView;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

/** The board takes the list's filters, and how many cards to show in each column. */
export class BoardQuery {
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['true', 'false']) overdue?: string;
  @IsOptional() @IsIn(FOLLOW_UP_VIEWS) followUp?: FollowUpView;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) perStage?: number;
}

export class FollowUpDto {
  /** When to follow up, as an ISO date and time. Checked against now in the service. */
  @IsISO8601({ strict: true }, { message: 'give the follow-up date and time' }) at: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export const BULK_MAX = 500;

export class BulkLeadsDto {
  @IsArray() @ArrayMinSize(1, { message: 'pick at least one lead' }) @ArrayMaxSize(BULK_MAX) @ArrayUnique() @IsUUID('all', { each: true }) ids: string[];
  @IsIn(BULK_LEAD_ACTIONS) action: BulkLeadAction;
  @ValidateIf((o: BulkLeadsDto) => o.action === 'reassign') @IsUUID('all', { message: 'pick the agent to give these leads to' }) agentId?: string;
  @ValidateIf((o: BulkLeadsDto) => o.action === 'stage') @IsUUID('all', { message: 'pick the stage to move these leads to' }) stageId?: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.note) note?: string;
}

export class StageChangeDto {
  @IsUUID() stageId: string;
  /** Why it moved. Needed when the lead is lost, so reports can say why deals fall through. */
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
