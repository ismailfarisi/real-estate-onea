import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { COMPLETION_STATUSES, FURNISHING, LIMITS, LISTING_STATUSES, PROPERTY_TYPES, PURPOSES, RENT_FREQUENCIES } from '@re/shared';
import { IsMediaUrl, IsPermit, IsVideoUrl } from '../../common/validation.js';

/** The agreement with the owner. Seen by admins only, never sent to portals or the website. */
export class ContractDto {
  @IsOptional() @IsString() @Length(1, 80) type?: string;
  @IsOptional() @IsDateString({ strict: true }) startsAt?: string;
  @IsOptional() @IsDateString({ strict: true }) expiresAt?: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.personName) ownerName?: string;
  @IsOptional() @IsBoolean() exclusive?: boolean;
  @IsOptional() @IsString() @MaxLength(60) formANumber?: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.note) notes?: string;
}

export class PortalsDto {
  @IsOptional() @IsBoolean() propertyFinder?: boolean;
  @IsOptional() @IsBoolean() bayut?: boolean;
  @IsOptional() @IsBoolean() dubizzle?: boolean;
}

/** Everything but the three fields a new listing must have (kept apart so "required" and "optional" never mix). */
class ListingFieldsDto {
  @IsOptional() @IsString() @MaxLength(LIMITS.description) description?: string;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(1) @Max(LIMITS.price) price?: number;
  @IsOptional() @IsIn(RENT_FREQUENCIES) rentFrequency?: string;
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) bedrooms?: number;
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) bathrooms?: number;
  @IsOptional() @IsInt() @Min(1) @Max(LIMITS.sizeSqft) sizeSqft?: number;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsString() @MaxLength(160) community?: string;
  @IsOptional() @IsString() @MaxLength(160) building?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsIn(FURNISHING) furnished?: string;
  @IsOptional() @IsIn(COMPLETION_STATUSES) completionStatus?: string;
  @IsOptional() @IsString() @MaxLength(160) developer?: string;
  /** A date (2027-06-30) or a quarter (Q3 2027). */
  @IsOptional() @IsString() @Length(4, 20) handoverDate?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.amenities) @IsString({ each: true }) @Length(1, 80, { each: true }) amenities?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(LIMITS.images)
  @Matches(/^(https?:\/\/[^\s<>"']+|\/[^\s<>"']+)$/, { each: true, message: 'each image must be a web address starting with https:// (or a path on this site starting with /)' })
  @MaxLength(1000, { each: true })
  images?: string[];
  @IsOptional() @IsVideoUrl() videoUrl?: string;
  @IsOptional() @IsMediaUrl() tourUrl?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.floorPlans) @IsMediaUrl({ each: true }) floorPlans?: string[];
  @IsOptional() @IsPermit() permitNumber?: string;
  @IsOptional() @ValidateNested() @Type(() => ContractDto) contract?: ContractDto;
  @IsOptional() @ValidateNested() @Type(() => PortalsDto) portals?: PortalsDto;
  @IsOptional() @IsBoolean() featured?: boolean;
  /** Who the listing belongs to. Agents can only pick themselves. */
  @IsOptional() @IsUUID() agentId?: string;
}

/** Editing: every field optional. */
export class ListingDto extends ListingFieldsDto {
  @IsOptional() @IsString() @Length(3, LIMITS.title) title?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @IsIn(PROPERTY_TYPES) propertyType?: string;
}

/** Creating: a title, a purpose and a property type are required. */
export class CreateListingDto extends ListingFieldsDto {
  @IsString() @Length(3, LIMITS.title) title!: string;
  @IsIn(PURPOSES) purpose!: 'sale' | 'rent' | 'off_plan';
  @IsIn(PROPERTY_TYPES) propertyType!: string;
}

export class ListListingsQuery {
  @IsOptional() @IsIn(LISTING_STATUSES) status?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['true']) mine?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

export class RejectDto {
  @IsString() @Length(3, LIMITS.note) reason: string;
}

export const BULK_LISTING_ACTIONS = ['approve', 'submit', 'archive', 'restore', 'reassign', 'feature', 'unfeature', 'portals'] as const;

export class BulkListingsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @IsUUID('all', { each: true }) ids!: string[];
  @IsIn(BULK_LISTING_ACTIONS) action!: (typeof BULK_LISTING_ACTIONS)[number];
  /** For reassign. */
  @IsOptional() @IsUUID() agentId?: string;
  /** For portals: the portals each listing should go to. */
  @IsOptional() @ValidateNested() @Type(() => PortalsDto) portals?: PortalsDto;
}
