import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { ACTIVITY_TYPES, LEAD_SOURCES, PURPOSES, LEAD_STAGE_CATEGORIES } from '@re/shared';

export class CreateLeadDto {
  @IsString() @Length(1, 200) name: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
  @IsOptional() @IsString() @MaxLength(200) sourceDetail?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @IsNumber() @Min(0) budgetMin?: number;
  @IsOptional() @IsNumber() @Min(0) budgetMax?: number;
  @IsOptional() @IsString() @MaxLength(5000) message?: string;
  @IsOptional() @IsUUID() listingId?: string;
  @IsOptional() @IsUUID() areaId?: string;
  /** Assign straight to this agent (needs leads.assign). */
  @IsOptional() @IsUUID() assignToAgentId?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

export class UpdateLeadDto {
  @IsOptional() @IsString() @Length(1, 200) name?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @IsNumber() @Min(0) budgetMin?: number;
  @IsOptional() @IsNumber() @Min(0) budgetMax?: number;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

export class ListLeadsQuery {
  @IsOptional() @IsUUID() stageId?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsIn(LEAD_SOURCES) source?: string;
  @IsOptional() @IsIn(LEAD_STAGE_CATEGORIES) category?: 'open' | 'won' | 'lost';
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['true', 'false']) overdue?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

export class StageChangeDto {
  @IsUUID() stageId: string;
  @IsOptional() @IsString() @MaxLength(2000) note?: string;
}

export class ActivityDto {
  @IsIn(ACTIVITY_TYPES.filter((t) => ['note', 'call', 'whatsapp', 'email', 'meeting', 'viewing'].includes(t)))
  type: 'note' | 'call' | 'whatsapp' | 'email' | 'meeting' | 'viewing';
  @IsOptional() @IsString() @MaxLength(5000) body?: string;
}

export class AssignDto {
  @IsUUID() agentId: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class BulkReassignDto {
  @IsUUID() fromAgentId: string;
  @IsUUID() toAgentId: string;
}

export class ImportLeadRow {
  @IsString() @Length(1, 200) name: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @IsString() @MaxLength(5000) message?: string;
}

export class ImportLeadsDto {
  @IsArray() @ArrayMaxSize(20000) @ValidateNested({ each: true }) @Type(() => ImportLeadRow) rows: ImportLeadRow[];
  @IsOptional() @IsString() @MaxLength(200) sourceDetail?: string;
}

export class StageDto {
  @IsString() @Length(1, 80) name: string;
  @IsIn(LEAD_STAGE_CATEGORIES) category: 'open' | 'won' | 'lost';
  @IsOptional() @IsInt() position?: number;
}
