import { BadRequestException } from '@nestjs/common';
import {
  BUTTON_SHAPES,
  HERO_ACTIONS,
  LANDING_ALIGNS,
  LANDING_BACKGROUNDS,
  LANDING_SPACINGS,
  HEX_COLOR_PATTERN,
  LANDING_FONTS,
  LANDING_LIMITS as L,
  LANDING_SECTION_INFO,
  LANDING_SECTION_TYPES,
  LIMITS,
  PURPOSES,
  SECTION_ID_PATTERN,
  SLUG_PATTERN,
  type LandingContent,
  type LandingSectionType,
  type LandingFont,
  type ButtonShape,
  type HeroAction,
} from '@re/shared';
import { plainToInstance, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
  validate,
  type ValidationError,
} from 'class-validator';
import { IsMediaUrl, IsPhone, IsSlug, IsVideoUrl, LowerCase } from '../../common/validation.js';
import { PaymentStepDto } from '../cms/project-data.js';

/*
 * A landing page's content is checked as strictly as any request body: every section's fields have a
 * fixed shape, unknown fields are refused, and errors name the exact field
 * (content.sections.2.data.images.0.url). Pages show text as text, never as HTML.
 */

const Color = () => Matches(new RegExp(`^${HEX_COLOR_PATTERN}$`), { message: '$property must be a colour like #1a1a1a' });
const Heading = () => [IsOptional(), IsString(), MaxLength(L.heading)];
const apply = (...ds: PropertyDecorator[]) => (t: object, k: string) => ds.forEach((d) => d(t, k));
/** Where a button goes: a web address, a path on the landing domain, or a #section. */
const ButtonLink = () => apply(
  Matches(/^(https:\/\/[^\s<>"']+|\/[^\s<>"']*|#[a-z0-9-]+)$/, { message: '$property must be a web address starting with https://, a path starting with /, or #section' }),
  MaxLength(LIMITS.url),
);
/** Needed when the button opens a link; checked whenever it's given. */
const LinkWhenNeeded = () => ValidateIf((o: { buttonAction?: string; buttonLink?: string }) => o.buttonAction === 'link' || o.buttonLink !== undefined);

class HeroDto {
  @IsString() @Length(1, L.heading) heading!: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) subheading?: string;
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsVideoUrl() video?: string;
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
  @IsOptional() @IsIn(HERO_ACTIONS) buttonAction?: string;
  @LinkWhenNeeded() @ButtonLink() buttonLink?: string;
  @IsOptional() @IsIn(['full', 'split']) layout?: string;
  @IsOptional() @IsIn(['medium', 'tall']) height?: string;
}

class HighlightDto {
  @IsString() @Length(1, L.highlightText) value!: string;
  @IsString() @Length(1, L.highlightText) label!: string;
}
class HighlightsDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.highlights) @ValidateNested({ each: true }) @Type(() => HighlightDto) items!: HighlightDto[];
}

class AboutDto {
  @apply(...Heading()) heading?: string;
  @IsString() @Length(1, L.body) body!: string;
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsIn(['left', 'right']) imageSide?: string;
}

class GalleryImageDto {
  @IsMediaUrl() url!: string;
  @IsOptional() @IsString() @MaxLength(L.caption) caption?: string;
}
class GalleryDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.galleryImages) @ValidateNested({ each: true }) @Type(() => GalleryImageDto) images!: GalleryImageDto[];
  @IsOptional() @IsIn(['carousel', 'grid']) layout?: string;
}

class VideoDto {
  @apply(...Heading()) heading?: string;
  /** May stay empty while the page is a draft; publishing needs it. */
  @IsString() @ValidateIf((o: VideoDto) => o.url !== '') @IsVideoUrl() url!: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
}

class PaymentPlanDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsArray() @ArrayMaxSize(LIMITS.paymentPlanSteps) @ValidateNested({ each: true }) @Type(() => PaymentStepDto) steps!: PaymentStepDto[];
}

class AmenitiesDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.amenities) @IsString({ each: true }) @Length(1, L.amenity, { each: true }) items!: string[];
}

class NearbyDto {
  @IsString() @Length(1, 80) place!: string;
  /** e.g. "5 min drive". */
  @IsString() @Length(1, 40) time!: string;
}
class MapDto {
  @apply(...Heading()) heading?: string;
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(-85) @Max(85) latitude!: number;
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(-180) @Max(180) longitude!: number;
  @IsOptional() @IsInt() @Min(3) @Max(18) zoom?: number;
  @IsOptional() @IsString() @MaxLength(200) address?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(L.nearby) @ValidateNested({ each: true }) @Type(() => NearbyDto) nearby?: NearbyDto[];
}

class FaqItemDto {
  @IsString() @Length(1, L.question) question!: string;
  @IsString() @Length(1, L.answer) answer!: string;
}
class FaqDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.faq) @ValidateNested({ each: true }) @Type(() => FaqItemDto) items!: FaqItemDto[];
}

class EnquiryDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
  @IsOptional() @IsBoolean() showCall?: boolean;
  @IsOptional() @IsBoolean() showWhatsapp?: boolean;
}

class TestimonialDto {
  @IsString() @Length(1, L.quote) quote!: string;
  @IsString() @Length(1, LIMITS.personName) name!: string;
  /** e.g. "Owner, Tower A". */
  @IsOptional() @IsString() @MaxLength(80) detail?: string;
  @IsOptional() @IsMediaUrl() photo?: string;
}
class TestimonialsDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.testimonials) @ValidateNested({ each: true }) @Type(() => TestimonialDto) items!: TestimonialDto[];
}

class CtaDto {
  @IsString() @Length(1, L.heading) heading!: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
  @IsOptional() @IsIn(HERO_ACTIONS) buttonAction?: string;
  @LinkWhenNeeded() @ButtonLink() buttonLink?: string;
}

class FloorPlanDto {
  /** e.g. "2 Bedroom". */
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() @IsString() @MaxLength(40) size?: string;
  @IsOptional() @IsString() @MaxLength(60) price?: string;
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsString() @MaxLength(L.caption) details?: string;
}
class FloorPlansDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsArray() @ArrayMaxSize(L.floorPlans) @ValidateNested({ each: true }) @Type(() => FloorPlanDto) items!: FloorPlanDto[];
}

class ListingsDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
  @IsOptional() @IsSlug() @MaxLength(160) areaSlug?: string;
  @IsOptional() @IsInt() @Min(L.listingsMin) @Max(L.listingsMax) limit?: number;
}

class BrochureDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  /** May stay empty while the page is a draft; publishing needs it. */
  @IsString() @ValidateIf((o: BrochureDto) => o.file !== '') @IsMediaUrl() file!: string;
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
}

class CountdownDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  /** May stay empty while the page is a draft; publishing needs it. */
  @IsString() @ValidateIf((o: CountdownDto) => o.endsAt !== '') @IsISO8601({ strict: true }, { message: 'endsAt must be a date and time like 2027-03-01T18:00:00+04:00' }) endsAt!: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) endedText?: string;
}

class TextDto {
  @apply(...Heading()) heading?: string;
  @IsString() @Length(1, L.body) body!: string;
}

class LogoDto {
  @IsMediaUrl() image!: string;
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() @Matches(/^https:\/\/[^\s<>"']+$/, { message: 'link must be a web address starting with https://' }) @MaxLength(LIMITS.url) link?: string;
}
class LogosDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.logos) @ValidateNested({ each: true }) @Type(() => LogoDto) items!: LogoDto[];
}

class TeamDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsArray() @ArrayMaxSize(L.team) @Matches(new RegExp(`^${SLUG_PATTERN}$`), { each: true, message: 'each advisor must be an advisor address like sara-khalil' }) @MaxLength(160, { each: true }) agents!: string[];
}

const SECTION_DTOS: Record<LandingSectionType, new () => object> = {
  hero: HeroDto, highlights: HighlightsDto, about: AboutDto, gallery: GalleryDto, video: VideoDto,
  payment_plan: PaymentPlanDto, amenities: AmenitiesDto, map: MapDto, faq: FaqDto, enquiry: EnquiryDto,
  testimonials: TestimonialsDto, cta: CtaDto, floor_plans: FloorPlansDto, listings: ListingsDto, brochure: BrochureDto,
  countdown: CountdownDto, text: TextDto, logos: LogosDto, team: TeamDto,
};

class HeaderButtonDto {
  @IsString() @Length(1, L.buttonLabel) label!: string;
  @IsIn(HERO_ACTIONS) action!: HeroAction;
  @ValidateIf((o: HeaderButtonDto) => o.action === 'link' || o.link !== undefined) @ButtonLink() link?: string;
}

class SectionStyleDto {
  @IsOptional() @IsIn(LANDING_BACKGROUNDS) background?: string;
  /** Needed for an "image" background. */
  @ValidateIf((o: SectionStyleDto) => o.background === 'image' || o.image !== undefined) @IsMediaUrl() image?: string;
  @IsOptional() @IsIn(LANDING_SPACINGS) spacing?: string;
  @IsOptional() @IsIn(LANDING_ALIGNS) align?: string;
}

class BrandingDto {
  @IsOptional() @IsString() @MaxLength(L.name) siteName?: string;
  @IsOptional() @IsMediaUrl() logo?: string;
  @IsOptional() @Color() primaryColor?: string;
  @IsOptional() @Color() backgroundColor?: string;
  @IsOptional() @Color() textColor?: string;
  @IsOptional() @IsIn(LANDING_FONTS) font?: LandingFont;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsPhone() whatsapp?: string;
  @IsOptional() @IsIn(BUTTON_SHAPES) buttonShape?: ButtonShape;
  @IsOptional() @ValidateNested() @Type(() => HeaderButtonDto) headerButton?: HeaderButtonDto;
}

class SeoDto {
  @IsOptional() @IsString() @MaxLength(70) title?: string;
  @IsOptional() @IsString() @MaxLength(160) description?: string;
  /** The picture shown when the page is shared. */
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsBoolean() noindex?: boolean;
}

class SectionDto {
  @Matches(new RegExp(`^${SECTION_ID_PATTERN}$`), { message: 'id must be 6 to 24 lower-case letters and digits' }) id!: string;
  @IsIn(LANDING_SECTION_TYPES) type!: string;
  @IsOptional() @IsBoolean() hidden?: boolean;
  @IsOptional() @IsString() @Length(1, L.navLabel) navLabel?: string;
  @IsOptional() @ValidateNested() @Type(() => SectionStyleDto) style?: SectionStyleDto;
  /** Checked against the section type's own fields below. */
  @IsObject() data!: Record<string, unknown>;
}

class PageTrackingDto {
  @IsOptional() @IsBoolean() off?: boolean;
}

class LeadRoutingDto {
  @IsOptional() @IsIn(PURPOSES) purpose?: string;
  @IsOptional() @IsSlug() @MaxLength(160) areaSlug?: string;
}

/** The whole page as the editor sends it. */
export class LandingContentDto {
  @ValidateNested() @Type(() => BrandingDto) branding!: BrandingDto;
  @ValidateNested() @Type(() => SeoDto) seo!: SeoDto;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() enquiryEmail?: string;
  @IsOptional() @ValidateNested() @Type(() => LeadRoutingDto) leads?: LeadRoutingDto;
  @IsOptional() @ValidateNested() @Type(() => PageTrackingDto) tracking?: PageTrackingDto;
  @IsArray() @ArrayMaxSize(L.sections) @ValidateNested({ each: true }) @Type(() => SectionDto) sections!: SectionDto[];
}

type FieldError = { field: string; messages: string[] };

function flatten(errors: ValidationError[], prefix: string): FieldError[] {
  return errors.flatMap((e) => {
    const field = `${prefix}.${e.property}`;
    return [...(e.constraints ? [{ field, messages: Object.values(e.constraints) }] : []), ...flatten(e.children ?? [], field)];
  });
}

const OPTS = { whitelist: true, forbidNonWhitelisted: true, validationError: { target: false, value: false } } as const;

/** "content.sections.2.data.images.0.url" → "Section 3: ". */
const where = (field: string) => {
  const m = /sections\.(\d+)/.exec(field);
  return m ? `Section ${Number(m[1]) + 1}: ` : '';
};

function fail(fields: FieldError[]): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: fields.map((f) => `${where(f.field)}${f.messages.join(', ')}`).join('. '), errors: fields });
}

/**
 * Checks a page's content and returns it cleaned (only known fields, numbers as numbers). Throws the
 * usual 400 with every problem listed, each named by its full path.
 */
export async function checkLandingContent(raw: unknown, prefix = 'content'): Promise<LandingContent> {
  const dto = plainToInstance(LandingContentDto, raw ?? {});
  const fields = flatten(await validate(dto, OPTS), prefix);
  if (fields.length) fail(fields);
  const seen = new Set<string>();
  const sections: LandingContent['sections'] = [];
  for (const [i, s] of dto.sections.entries()) {
    const at = `${prefix}.sections.${i}`;
    if (seen.has(s.id)) fields.push({ field: `${at}.id`, messages: ['two sections have the same id'] });
    seen.add(s.id);
    const type = s.type as LandingSectionType;
    const data = plainToInstance(SECTION_DTOS[type], s.data);
    const problems = flatten(await validate(data, OPTS), `${at}.data`);
    if (!problems.length && type === 'payment_plan') {
      const steps = (data as PaymentPlanDto).steps;
      const total = Math.round(steps.reduce((sum, p) => sum + p.percent, 0) * 100) / 100;
      if (steps.length && total !== 100) problems.push({ field: `${at}.data.steps`, messages: [`the payment plan must add up to 100% (it adds up to ${total}%)`] });
    }
    fields.push(...problems);
    const style = s.style ? JSON.parse(JSON.stringify(s.style)) : undefined;
    sections.push({
      id: s.id, type, ...(s.hidden ? { hidden: true } : {}), ...(s.navLabel ? { navLabel: s.navLabel } : {}),
      ...(style && Object.keys(style).length ? { style } : {}), data: JSON.parse(JSON.stringify(data)),
    } as LandingContent['sections'][number]);
  }
  if (fields.length) fail(fields);
  const clean = <T extends object>(o: T) => JSON.parse(JSON.stringify(o)) as T;
  const leads = dto.leads ? clean(dto.leads) : undefined;
  return {
    branding: clean(dto.branding),
    seo: clean(dto.seo),
    ...(dto.enquiryEmail ? { enquiryEmail: dto.enquiryEmail } : {}),
    ...(leads && Object.keys(leads).length ? { leads: leads as LandingContent['leads'] } : {}),
    ...(dto.tracking?.off ? { tracking: { off: true } } : {}),
    sections,
  };
}

/** What still has to be filled in before a page can go live. Drafts may be unfinished; live pages may not. */
export function publishProblems(c: LandingContent): FieldError[] {
  const out: FieldError[] = [];
  const visible = c.sections.filter((s) => !s.hidden);
  if (!visible.length) out.push({ field: 'content.sections', messages: ['a page needs at least one section that isn’t hidden'] });
  c.sections.forEach((s, i) => {
    if (s.hidden) return;
    const name = `${LANDING_SECTION_INFO[s.type].label} (section ${i + 1})`;
    const at = `content.sections.${i}.data`;
    if (s.type === 'video' && !s.data.url) out.push({ field: `${at}.url`, messages: [`${name} needs a video link or an uploaded video`] });
    if (s.type === 'gallery' && !s.data.images.length) out.push({ field: `${at}.images`, messages: [`${name} needs at least one photo`] });
    if ((s.type === 'highlights' || s.type === 'amenities' || s.type === 'faq') && !s.data.items.length) out.push({ field: `${at}.items`, messages: [`${name} is empty`] });
    if (s.type === 'payment_plan' && !s.data.steps.length) out.push({ field: `${at}.steps`, messages: [`${name} has no steps`] });
    if ((s.type === 'testimonials' || s.type === 'logos' || s.type === 'floor_plans') && !s.data.items.length) out.push({ field: `${at}.items`, messages: [`${name} is empty`] });
    if (s.type === 'team' && !s.data.agents.length) out.push({ field: `${at}.agents`, messages: [`${name} has no advisors`] });
    if (s.type === 'brochure' && !s.data.file) out.push({ field: `${at}.file`, messages: [`${name} needs a PDF`] });
    if (s.type === 'countdown' && !s.data.endsAt) out.push({ field: `${at}.endsAt`, messages: [`${name} needs an end date and time`] });
  });
  return out;
}

export function failPublish(problems: FieldError[]): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: `Not ready to publish: ${problems.map((p) => p.messages.join(', ')).join('; ')}`, errors: problems });
}
