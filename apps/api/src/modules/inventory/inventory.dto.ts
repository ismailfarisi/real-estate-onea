import { LIMITS, UNIT_STATES, type UnitState } from '@re/shared';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, IsUrl, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { PROVIDERS } from './providers.js';

export class SourceDto {
  @IsOptional() @IsString() @Length(2, 160) name?: string;
  @IsOptional() @IsString() @MaxLength(160) developer?: string;
  @ValidateIf((o: SourceDto) => o.projectId !== undefined && o.projectId !== null) @IsUUID() projectId?: string | null;
  @ValidateIf((o: SourceDto) => o.areaId !== undefined && o.areaId !== null) @IsUUID() areaId?: string | null;
  @IsOptional() @IsIn(['upload', ...PROVIDERS.map((p) => p.key)]) provider?: string;
  @IsOptional() @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(1000) feedUrl?: string;
  @IsOptional() @IsString() @Length(4, 500) feedToken?: string;
  @IsOptional() @IsInt() @Min(1) @Max(168) everyHours?: number;
  @IsOptional() @IsBoolean() fullList?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(90) staleAfterDays?: number;
  @IsOptional() @IsBoolean() showOnSite?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class PriceListDto {
  /** The sheet as rows of cells, exactly as it was read. */
  @IsArray() @ArrayMaxSize(6000) @IsArray({ each: true }) table!: string[][];
  @IsOptional() @IsString() @MaxLength(200) fileName?: string;
}

export class DecisionDto {
  @IsBoolean() approve!: boolean;
  /** The lines to take; leave out for all of them. */
  @IsOptional() @IsArray() @ArrayMaxSize(20_000) @IsUUID(undefined, { each: true }) changes?: string[];
}

export class BatchQuery {
  @IsOptional() @IsUUID() sourceId?: string;
}

export class UnitQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10_000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
  @IsOptional() @IsUUID() sourceId?: string;
  @IsOptional() @IsIn(UNIT_STATES) state?: UnitState;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(LIMITS.rooms) bedrooms?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(LIMITS.price) priceMax?: number;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}

export class UnitDto {
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(50_000) @Max(LIMITS.price) price?: number;
  @IsOptional() @IsIn(UNIT_STATES) state?: UnitState;
}

export class ListUnitDto {
  @IsOptional() @IsUUID() agentId?: string;
}
