import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsDateString, IsIn, IsNumber, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { DEAL_STATUSES, LIMITS, PAYOUT_STATUSES, PURPOSES } from '@re/shared';
import { NotLessThan } from '../../common/validation.js';

const Money = () => (target: object, key: string) => {
  IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })(target, key);
  Min(0)(target, key);
  Max(LIMITS.price)(target, key);
};

export class AgreementDto {
  @IsOptional() @IsString() @Length(1, 80) type?: string;
  @IsOptional() @IsDateString({ strict: true }) signedAt?: string;
  @IsOptional() @Matches(/^https?:\/\/[^\s<>"']+$/, { message: 'documentUrl must be a web address starting with https://' }) @MaxLength(1000) documentUrl?: string;
  @IsOptional() @IsString() @MaxLength(LIMITS.note) notes?: string;
}

export class SplitDto {
  @IsUUID() agentId: string;
  @IsNumber({ allowNaN: false, maxDecimalPlaces: 2 }) @Min(0.01) @Max(100) sharePercent: number;
  @IsOptional() @IsNumber({ allowNaN: false, maxDecimalPlaces: 2 }) @Min(0) @Max(100) agentRatePercent?: number;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CreateDealDto {
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() listingId?: string;
  @IsIn(PURPOSES) purpose: 'sale' | 'rent' | 'off_plan';
  @Money() @Min(1) @NotLessThan('commissionTotal', { message: 'the commission can\'t be more than the deal value' }) value: number;
  /** Leave empty to use the usual rate (2% sale, 5% rent). */
  @IsOptional() @Money() commissionTotal?: number;
  @IsOptional() @IsDateString({ strict: true }) expectedCloseAt?: string;
  @IsOptional() @ValidateNested() @Type(() => AgreementDto) agreement?: AgreementDto;
  /** Defaults to 100% to the lead's agent at the brokerage's default rate. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(LIMITS.splits) @ValidateNested({ each: true }) @Type(() => SplitDto) splits?: SplitDto[];
}

export class UpdateDealDto {
  @IsOptional() @IsIn(DEAL_STATUSES) status?: 'in_progress' | 'agreement_signed' | 'completed' | 'cancelled';
  @IsOptional() @Money() @Min(1) value?: number;
  @IsOptional() @Money() commissionTotal?: number;
  @IsOptional() @ValidateNested() @Type(() => AgreementDto) agreement?: AgreementDto;
  @IsOptional() @IsDateString({ strict: true }) expectedCloseAt?: string;
}

export class SplitsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(LIMITS.splits) @ValidateNested({ each: true }) @Type(() => SplitDto) splits: SplitDto[];
}

export class PayoutDto {
  @IsIn(PAYOUT_STATUSES) status: 'pending' | 'approved' | 'paid';
}
