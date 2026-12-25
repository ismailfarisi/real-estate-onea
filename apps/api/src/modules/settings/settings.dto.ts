import { Type } from 'class-transformer';
import { ASSISTANT_MODES, type AssistantMode } from '@re/shared';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';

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
  @IsOptional() @IsBoolean() handoverFilter?: boolean;
  @IsOptional() @IsBoolean() requireApproval?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(APPROVAL_FIELD_CHOICES.length) @IsString({ each: true }) @IsIn(APPROVAL_FIELD_CHOICES, { each: true }) requiredForApproval?: string[];
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) staleAfterDays?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(365) hideAfterDays?: number;
}
class InvestorSettings {
  @IsOptional() @IsBoolean() enabled?: boolean;
}
class CommissionSettings {
  @IsOptional() @Type(() => Number) @Min(0) @Max(100) defaultAgentSharePercent?: number;
}
class IntegrationSettings {
  @IsOptional() @IsBoolean() whatsappTracking?: boolean;
  @IsOptional() @IsBoolean() callTracking?: boolean;
}

class NotificationSettings {
  @IsOptional() @IsBoolean() email?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(24 * 60) followUpLeadMinutes?: number;
}

const HoursList = (max: number) => (target: object, key: string) => {
  IsOptional()(target, key);
  IsArray()(target, key);
  ArrayMaxSize(4)(target, key);
  IsInt({ each: true })(target, key);
  Min(1, { each: true })(target, key);
  Max(max, { each: true })(target, key);
};
const Clock = () => Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: '$property should be a time like 10:00' });
class AssistantSettings {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsBoolean() searchBox?: boolean;
  @IsOptional() @IsString() @Length(2, 40) @Matches(/^[^<>\u0000-\u001f]+$/) name?: string;
  @IsOptional() @IsIn(ASSISTANT_MODES) mode?: AssistantMode;
  @IsOptional() @IsString() @Matches(/^$|^[A-Za-z0-9._:/-]{3,100}$/, { message: 'model should be a model name like vendor/model-name' }) model?: string;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0) @Max(10_000) monthlyBudgetUsd?: number;
  @IsOptional() @IsInt() @Min(5) @Max(200) maxMessages?: number;
  @HoursList(24 * 30) followUpHours?: number[];
  @IsOptional() @Matches(/^$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, { message: 'handoverUserId should be a person on the team' }) handoverUserId?: string;
}
class ViewingSettings {
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(7) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) days?: number[];
  @IsOptional() @Clock() from?: string;
  @IsOptional() @Clock() to?: string;
  @IsOptional() @IsIn([15, 30, 45, 60, 90, 120]) slotMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(14 * 24) noticeHours?: number;
  @IsOptional() @IsIn(['agent', 'instant']) confirm?: 'agent' | 'instant';
  @HoursList(24 * 7) reminderHours?: number[];
}
class PhoneSettings {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsString() @MaxLength(80) approval?: string;
  @IsOptional() @Matches(/^$|^\+971\d{8,9}$/, { message: 'number should be a UAE number like +97141234567' }) number?: string;
  @IsOptional() @Clock() from?: string;
  @IsOptional() @Clock() to?: string;
}
class VoiceSettings {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(30) maxMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(5000) dailyMinutes?: number;
  @IsOptional() @ValidateNested() @Type(() => PhoneSettings) phone?: PhoneSettings;
}
class WhatsappSettings {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @Matches(/^$|^\d{8,20}$/, { message: 'phoneNumberId is the phone number ID from Meta: digits only' }) phoneNumberId?: string;
}

/** An ID field that may be left empty while the platform is off. */
const Id = (pattern: RegExp, what: string) => (target: object, key: string) => {
  IsString()(target, key);
  MaxLength(60)(target, key);
  Matches(new RegExp(`^$|${pattern.source}`), { message: `${key} should be ${what}` })(target, key);
};

// Each platform is sent whole (all its fields), since a change replaces the platform's settings.
class MetaTracking {
  @IsBoolean() enabled: boolean;
  @Id(/^\d{10,20}$/, 'the Meta pixel (dataset) ID: 10 to 20 digits') pixelId: string;
  @Id(/^TEST[A-Z0-9]{2,20}$/, 'a test code from Events Manager, like TEST12345') testEventCode: string;
}
class TikTokTracking {
  @IsBoolean() enabled: boolean;
  @Id(/^[A-Z0-9]{10,30}$/, 'the TikTok pixel code: capital letters and digits') pixelId: string;
  @Id(/^\d{10,25}$/, 'the CRM event set ID from TikTok Events Manager: digits only') crmEventSetId: string;
}
class GoogleTracking {
  @IsBoolean() enabled: boolean;
  @Id(/^AW-\d{6,15}$/, 'the Google Ads ID, like AW-123456789') adsId: string;
  @Id(/^[A-Za-z0-9_-]{4,40}$/, 'the conversion label from Google Ads') leadLabel: string;
}
class SnapchatTracking {
  @IsBoolean() enabled: boolean;
  @Id(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'the Snap pixel ID from Snapchat Ads Manager') pixelId: string;
}
const EventName = () => (target: object, key: string) => {
  IsString()(target, key);
  Matches(/^[A-Za-z][A-Za-z0-9_ ]{1,49}$/, { message: `${key} should be an event name of letters, digits and underscores` })(target, key);
};
class TrackingEvents {
  @EventName() lead: string;
  @EventName() qualified: string;
  @EventName() won: string;
}
class TrackingSettings {
  @IsOptional() @IsBoolean() consentBanner?: boolean;
  @IsOptional() @ValidateNested() @Type(() => MetaTracking) meta?: MetaTracking;
  @IsOptional() @ValidateNested() @Type(() => TikTokTracking) tiktok?: TikTokTracking;
  @IsOptional() @ValidateNested() @Type(() => GoogleTracking) google?: GoogleTracking;
  @IsOptional() @ValidateNested() @Type(() => SnapchatTracking) snapchat?: SnapchatTracking;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(1, 60, { each: true }) qualifiedStages?: string[];
  @IsOptional() @ValidateNested() @Type(() => TrackingEvents) events?: TrackingEvents;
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
  @IsOptional() @ValidateNested() @Type(() => NotificationSettings) notifications?: NotificationSettings;
  @IsOptional() @ValidateNested() @Type(() => AssistantSettings) assistant?: AssistantSettings;
  @IsOptional() @ValidateNested() @Type(() => VoiceSettings) voice?: VoiceSettings;
  @IsOptional() @ValidateNested() @Type(() => InvestorSettings) investors?: InvestorSettings;
  @IsOptional() @ValidateNested() @Type(() => ViewingSettings) viewings?: ViewingSettings;
  @IsOptional() @ValidateNested() @Type(() => WhatsappSettings) whatsapp?: WhatsappSettings;
  @IsOptional() @ValidateNested() @Type(() => TrackingSettings) tracking?: TrackingSettings;
}
