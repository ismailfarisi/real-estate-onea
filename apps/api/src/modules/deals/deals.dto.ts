import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsDateString, IsIn, IsNumber, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { DEAL_STATUSES, PAYOUT_STATUSES, PURPOSES } from '@re/shared';

export class SplitDto {
  @IsUUID() agentId: string;
  @IsNumber() @Min(0.01) @Max(100) sharePercent: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) agentRatePercent?: number;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class CreateDealDto {
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() listingId?: string;
  @IsIn(PURPOSES) purpose: 'sale' | 'rent' | 'off_plan';
  @IsNumber() @Min(0) value: number;
  /** Leave empty to use the usual rate (2% sale, 5% rent). */
  @IsOptional() @IsNumber() @Min(0) commissionTotal?: number;
  @IsOptional() @IsDateString() expectedCloseAt?: string;
  @IsOptional() @IsObject() agreement?: { type?: string; signedAt?: string; documentUrl?: string; notes?: string };
  /** Defaults to 100% to the lead's agent at the brokerage's default rate. */
  @IsOptional() @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => SplitDto) splits?: SplitDto[];
}

export class UpdateDealDto {
  @IsOptional() @IsIn(DEAL_STATUSES) status?: 'in_progress' | 'agreement_signed' | 'completed' | 'cancelled';
  @IsOptional() @IsNumber() @Min(0) value?: number;
  @IsOptional() @IsNumber() @Min(0) commissionTotal?: number;
  @IsOptional() @IsObject() agreement?: { type?: string; signedAt?: string; documentUrl?: string; notes?: string };
  @IsOptional() @IsDateString() expectedCloseAt?: string;
}

export class SplitsDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => SplitDto) splits: SplitDto[];
}

export class PayoutDto {
  @IsIn(PAYOUT_STATUSES) status: 'pending' | 'approved' | 'paid';
}
