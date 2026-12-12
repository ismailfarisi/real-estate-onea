import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min } from 'class-validator';
import { LISTING_STATUSES, PROPERTY_TYPES, PURPOSES } from '@re/shared';

export class ListingDto {
  @IsOptional() @IsString() @Length(3, 220) title?: string;
  @IsOptional() @IsString() @MaxLength(20000) description?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: 'sale' | 'rent' | 'off_plan';
  @IsOptional() @IsIn(PROPERTY_TYPES) propertyType?: string;
  @IsOptional() @IsNumber() @Min(0) price?: number;
  @IsOptional() @IsIn(['yearly', 'monthly', 'weekly', 'daily']) rentFrequency?: string;
  @IsOptional() @IsInt() @Min(0) @Max(50) bedrooms?: number;
  @IsOptional() @IsInt() @Min(0) @Max(50) bathrooms?: number;
  @IsOptional() @IsInt() @Min(0) sizeSqft?: number;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsString() @MaxLength(160) community?: string;
  @IsOptional() @IsString() @MaxLength(160) building?: string;
  @IsOptional() @IsNumber() latitude?: number;
  @IsOptional() @IsNumber() longitude?: number;
  @IsOptional() @IsIn(['furnished', 'unfurnished', 'partly']) furnished?: string;
  @IsOptional() @IsIn(['ready', 'off_plan']) completionStatus?: string;
  @IsOptional() @IsString() @MaxLength(160) developer?: string;
  @IsOptional() @IsString() @MaxLength(20) handoverDate?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) amenities?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) images?: string[];
  @IsOptional() @IsString() @MaxLength(60) permitNumber?: string;
  @IsOptional() @IsObject() contract?: Record<string, unknown>;
  @IsOptional() @IsObject() portals?: { propertyFinder?: boolean; bayut?: boolean; dubizzle?: boolean };
  @IsOptional() @IsBoolean() featured?: boolean;
  /** Who the listing belongs to. Agents can only pick themselves. */
  @IsOptional() @IsUUID() agentId?: string;
}

export class CreateListingDto extends ListingDto {
  @IsString() @Length(3, 220) declare title: string;
  @IsIn(PURPOSES) declare purpose: 'sale' | 'rent' | 'off_plan';
  @IsIn(PROPERTY_TYPES) declare propertyType: string;
}

export class ListListingsQuery {
  @IsOptional() @IsIn(LISTING_STATUSES) status?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsIn(['true']) mine?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

export class RejectDto {
  @IsString() @Length(3, 2000) reason: string;
}
