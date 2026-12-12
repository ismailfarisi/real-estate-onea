import { BadRequestException } from '@nestjs/common';
import { LIMITS, PROPERTY_TYPES } from '@re/shared';
import { plainToInstance, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Max, MaxLength, Min, ValidateNested, validate, type ValidationError } from 'class-validator';
import { IsMediaUrl, IsSlug, IsVideoUrl, NotLessThan } from '../../common/validation.js';

export class PaymentStepDto {
  /** e.g. "Down payment", "During construction", "On handover". */
  @IsString() @Length(1, 80) label!: string;
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0.5) @Max(100) percent!: number;
  /** When it's due, e.g. "On booking" or "Q4 2027". */
  @IsOptional() @IsString() @MaxLength(160) milestone?: string;
}

export class UnitTypeDto {
  @IsIn(PROPERTY_TYPES) type!: string;
  @IsOptional() @IsInt() @Min(0) @Max(LIMITS.rooms) bedrooms?: number;
  @IsOptional() @IsInt() @Min(1) @Max(LIMITS.sizeSqft) sizeFrom?: number;
  @IsOptional() @IsInt() @Min(1) @Max(LIMITS.sizeSqft) @NotLessThan('sizeFrom') sizeTo?: number;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(1) @Max(LIMITS.price) priceFrom?: number;
}

/** The structured details of an off-plan project page. */
export class ProjectDataDto {
  @IsOptional() @IsString() @Length(1, 160) developer?: string;
  /** A date (2027-06-30) or a quarter (Q3 2027). */
  @IsOptional() @IsString() @Length(4, 20) handover?: string;
  @IsOptional() @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(1) @Max(LIMITS.price) startingPrice?: number;
  /** The area's web address, so enquiries go to that area's team. */
  @IsOptional() @IsSlug() @MaxLength(160) areaSlug?: string;
  @IsOptional() @IsString() @MaxLength(200) location?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.paymentPlanSteps) @ValidateNested({ each: true }) @Type(() => PaymentStepDto) paymentPlan?: PaymentStepDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.unitTypes) @ValidateNested({ each: true }) @Type(() => UnitTypeDto) unitTypes?: UnitTypeDto[];
  /** A PDF people get after leaving their details. */
  @IsOptional() @IsMediaUrl() brochureUrl?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.images) @IsMediaUrl({ each: true }) images?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.floorPlans) @IsMediaUrl({ each: true }) floorPlans?: string[];
  @IsOptional() @IsVideoUrl() videoUrl?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(LIMITS.amenities) @IsString({ each: true }) @Length(1, 80, { each: true }) amenities?: string[];
}

function flatten(errors: ValidationError[], prefix: string): { field: string; messages: string[] }[] {
  return errors.flatMap((e) => {
    const field = `${prefix}.${e.property}`;
    return [...(e.constraints ? [{ field, messages: Object.values(e.constraints) }] : []), ...flatten(e.children ?? [], field)];
  });
}

/** Checks a project's extra fields with the same strictness (and error shape) as a request body. */
export async function checkProjectData(data: unknown): Promise<ProjectDataDto> {
  const dto = plainToInstance(ProjectDataDto, data ?? {});
  const fields = flatten(await validate(dto, { whitelist: true, forbidNonWhitelisted: true, validationError: { target: false, value: false } }), 'data');
  const plan = dto.paymentPlan ?? [];
  if (!fields.length && plan.length) {
    const total = Math.round(plan.reduce((s, p) => s + p.percent, 0) * 100) / 100;
    if (total !== 100) fields.push({ field: 'data.paymentPlan', messages: [`the payment plan must add up to 100% (it adds up to ${total}%)`] });
  }
  if (fields.length) {
    throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: fields.map((f) => f.messages.join(', ')).join('. '), errors: fields });
  }
  return dto;
}
