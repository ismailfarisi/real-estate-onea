import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from 'class-validator';

/** Fields an admin can require before a listing may be approved. */
export const APPROVAL_FIELD_CHOICES = [
  'title', 'description', 'price', 'images', 'permitNumber', 'bedrooms', 'bathrooms', 'sizeSqft', 'areaId',
  'contract.type', 'contract.expiresAt', 'contract.ownerName', 'contract.startsAt',
] as const;

class AssignmentSettings {
  @IsOptional() @IsBoolean() useListingAgent?: boolean;
  @IsOptional() @IsBoolean() useAreaTeam?: boolean;
  @IsOptional() @IsIn(['round_robin', 'pool']) fallback?: 'round_robin' | 'pool';
}
class NoResponseSettings {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(7 * 24 * 60) minutes?: number;
  @IsOptional() @IsIn(['next_agent', 'team_leader']) action?: 'next_agent' | 'team_leader';
  @IsOptional() @IsInt() @Min(0) @Max(20) maxEscalations?: number;
}
class PoolSettings {
  @IsOptional() @IsInt() @Min(0) @Max(1000) dailyClaimCap?: number;
  @IsOptional() @IsInt() @Min(0) @Max(24 * 365) returnAfterHours?: number;
}
class DuplicateSettings {
  @IsOptional() @IsIn(['existing_agent', 'new_assignment']) strategy?: 'existing_agent' | 'new_assignment';
  @IsOptional() @IsInt() @Min(0) @Max(3650) matchWindowDays?: number;
}
class AgentExitSettings {
  @IsOptional() @IsIn(['team_leader', 'round_robin', 'pool']) onTerminate?: 'team_leader' | 'round_robin' | 'pool';
  @IsOptional() @IsIn(['keep', 'team_leader', 'round_robin']) onLeave?: 'keep' | 'team_leader' | 'round_robin';
  @IsOptional() @IsBoolean() pauseAssignmentsOnLeave?: boolean;
}
class ListingSettings {
  @IsOptional() @IsBoolean() requireApproval?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(APPROVAL_FIELD_CHOICES.length) @IsString({ each: true }) @IsIn(APPROVAL_FIELD_CHOICES, { each: true }) requiredForApproval?: string[];
}
class CommissionSettings {
  @IsOptional() @Type(() => Number) @Min(0) @Max(100) defaultAgentSharePercent?: number;
}
class IntegrationSettings {
  @IsOptional() @IsBoolean() whatsappTracking?: boolean;
  @IsOptional() @IsBoolean() callTracking?: boolean;
}

/** A partial update: send only the sections and fields that change. */
export class SettingsPatchDto {
  @IsOptional() @ValidateNested() @Type(() => AssignmentSettings) assignment?: AssignmentSettings;
  @IsOptional() @ValidateNested() @Type(() => NoResponseSettings) noResponse?: NoResponseSettings;
  @IsOptional() @ValidateNested() @Type(() => PoolSettings) pool?: PoolSettings;
  @IsOptional() @ValidateNested() @Type(() => DuplicateSettings) duplicates?: DuplicateSettings;
  @IsOptional() @ValidateNested() @Type(() => AgentExitSettings) agentExit?: AgentExitSettings;
  @IsOptional() @ValidateNested() @Type(() => ListingSettings) listings?: ListingSettings;
  @IsOptional() @ValidateNested() @Type(() => CommissionSettings) commission?: CommissionSettings;
  @IsOptional() @ValidateNested() @Type(() => IntegrationSettings) integrations?: IntegrationSettings;
}
