import { INVESTOR_STAGES, type InvestorStage, type Lang, LANG_CODES, LIMITS, MARKET_FIGURE_KINDS, type MarketFigureKind, PROPERTY_TYPES, type PropertyType, REPORT_MAX_ITEMS } from '@re/shared';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min } from 'class-validator';

const plain = { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 };

export class ProfileDto {
  @IsOptional() @IsNumber(plain) @Min(1) @Max(LIMITS.price) budgetMin?: number | null;
  @IsOptional() @IsNumber(plain) @Min(1) @Max(LIMITS.price) budgetMax?: number | null;
  @IsOptional() @IsNumber({ ...plain, maxDecimalPlaces: 1 }) @Min(0.5) @Max(30) targetYield?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(160, { each: true }) areas?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(PROPERTY_TYPES.length) @IsIn(PROPERTY_TYPES, { each: true }) types?: PropertyType[];
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) minBeds?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) maxBeds?: number | null;
  @IsOptional() @IsIn(INVESTOR_STAGES) stage?: InvestorStage;
  @IsOptional() @IsInt() @Min(1) @Max(50) holdYears?: number | null;
  @IsOptional() @IsIn(LANG_CODES) language?: Lang;
  @IsOptional() @IsString() @MaxLength(1000) note?: string | null;
  @IsOptional() @IsBoolean() active?: boolean;
  /** They agreed to get alerts by email. */
  @IsOptional() @IsBoolean() alertsOk?: boolean;
}

export class NewInvestorDto extends ProfileDto {
  @IsUUID() leadId!: string;
}

export class NewReportDto {
  @IsOptional() @IsArray() @ArrayMaxSize(REPORT_MAX_ITEMS) @IsUUID(undefined, { each: true }) listings?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(REPORT_MAX_ITEMS) @IsUUID(undefined, { each: true }) units?: string[];
  @IsOptional() @IsIn(LANG_CODES) language?: Lang;
}

export class ReportTextDto {
  @IsString() @Length(10, 3000) text!: string;
}

export class ReportDecisionDto {
  @IsBoolean() approve!: boolean;
  @IsOptional() @IsIn(['email', 'self']) via?: 'email' | 'self';
}

export class FigureDto {
  @IsIn(MARKET_FIGURE_KINDS) kind!: MarketFigureKind;
  @IsOptional() @IsUUID() areaId?: string;
  @IsOptional() @IsUUID() projectId?: string;
  @IsOptional() @IsString() @Length(1, 160) building?: string;
  @IsOptional() @IsIn(PROPERTY_TYPES) propertyType?: PropertyType;
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) bedrooms?: number;
  @IsNumber(plain) value!: number;
  /** Where it is from, in words a client could read. */
  @IsString() @Length(3, 160) source!: string;
  @Matches(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, { message: 'asOf must be a date like 2027-05-03' }) asOf!: string;
}
