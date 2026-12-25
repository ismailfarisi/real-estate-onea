import { BadRequestException } from '@nestjs/common';
import {
  BUTTON_SHAPES,
  HERO_ACTIONS,
  LANDING_ALIGNS,
  LANDING_BACKGROUNDS,
  LANDING_SPACINGS,
  HEX_COLOR_PATTERN,
  LANDING_FONTS,
  LANDING_ICONS,
  LANDING_LANGUAGES,
  LANDING_PAGE_PATH_PATTERN,
  LANDING_RESERVED_PATHS,
  LANDING_LIMITS as L,
  LANDING_SECTION_INFO,
  LANDING_SECTION_TYPES,
  LIMITS,
  PURPOSES,
  SECTION_ID_PATTERN,
  SLUG_PATTERN,
  type LandingContent,
  type LandingSection,
  type LandingSectionType,
  type LandingSubPage,
  type LandingFont,
  type ButtonShape,
  type HeroAction,
  type LandingLanguage,
} from '@re/shared';
import { plainToInstance, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNotIn,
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

class HighlightDto {
  @IsString() @Length(1, L.highlightText) value!: string;
  @IsString() @Length(1, L.highlightText) label!: string;
}

class HeroDto {
  @IsString() @Length(1, L.heading) heading!: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) subheading?: string;
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsVideoUrl() video?: string;
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
  @IsOptional() @IsIn(HERO_ACTIONS) buttonAction?: string;
  @LinkWhenNeeded() @ButtonLink() buttonLink?: string;
  @IsOptional() @IsIn(['full', 'split', 'form']) layout?: string;
  @IsOptional() @IsIn(['medium', 'tall']) height?: string;
  @IsOptional() @IsString() @MaxLength(80) eyebrow?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(L.heroFacts) @ValidateNested({ each: true }) @Type(() => HighlightDto) facts?: HighlightDto[];
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) button2Label?: string;
  @IsOptional() @IsIn(HERO_ACTIONS) button2Action?: string;
  @ValidateIf((o: HeroDto) => o.button2Action === 'link' || o.button2Link !== undefined) @ButtonLink() button2Link?: string;
  @IsOptional() @IsString() @MaxLength(L.heading) formHeading?: string;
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
  @IsOptional() @IsString() @MaxLength(L.body) text?: string;
}

class PaymentPlanDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsArray() @ArrayMaxSize(LIMITS.paymentPlanSteps) @ValidateNested({ each: true }) @Type(() => PaymentStepDto) steps!: PaymentStepDto[];
}

class AmenitiesDto {
  @apply(...Heading()) heading?: string;
  @IsArray() @ArrayMaxSize(L.amenities) @IsString({ each: true }) @Length(1, L.amenity, { each: true }) items!: string[];
  @IsOptional() @IsIn(['list', 'icons']) layout?: string;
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

class QuestionDto {
  /** e.g. "Budget". */
  @IsString() @Length(1, L.option) label!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(L.questionOptions) @IsString({ each: true }) @Length(1, L.option, { each: true }) options!: string[];
}
class EnquiryDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
  @IsOptional() @IsBoolean() showCall?: boolean;
  @IsOptional() @IsBoolean() showWhatsapp?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(L.questions) @ValidateNested({ each: true }) @Type(() => QuestionDto) questions?: QuestionDto[];
  @IsOptional() @IsBoolean() hideMessage?: boolean;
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

class UnitDto {
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() @IsString() @MaxLength(60) size?: string;
  @IsOptional() @IsString() @MaxLength(60) price?: string;
  /** e.g. "Last 3 units". */
  @IsOptional() @IsString() @MaxLength(60) note?: string;
}
class UnitsDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsArray() @ArrayMaxSize(L.units) @ValidateNested({ each: true }) @Type(() => UnitDto) items!: UnitDto[];
  @IsOptional() @IsString() @MaxLength(L.buttonLabel) buttonLabel?: string;
}

class FeatureDto {
  @IsString() @Length(1, 80) title!: string;
  @IsOptional() @IsString() @MaxLength(L.featureText) text?: string;
  @IsOptional() @IsIn(LANDING_ICONS) icon?: string;
  @IsOptional() @IsMediaUrl() image?: string;
}
class FeaturesDto {
  @apply(...Heading()) heading?: string;
  @IsOptional() @IsString() @MaxLength(L.subheading) text?: string;
  @IsArray() @ArrayMaxSize(L.features) @ValidateNested({ each: true }) @Type(() => FeatureDto) items!: FeatureDto[];
}

class DeveloperDto {
  @apply(...Heading()) heading?: string;
  @IsString() @Length(1, 160) name!: string;
  @IsOptional() @IsMediaUrl() logo?: string;
  @IsOptional() @IsString() @MaxLength(L.body) body?: string;
  @IsOptional() @IsMediaUrl() image?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(L.stats) @ValidateNested({ each: true }) @Type(() => HighlightDto) stats?: HighlightDto[];
}

const SECTION_DTOS: Record<LandingSectionType, new () => object> = {
  hero: HeroDto, highlights: HighlightsDto, about: AboutDto, gallery: GalleryDto, video: VideoDto,
  payment_plan: PaymentPlanDto, amenities: AmenitiesDto, map: MapDto, faq: FaqDto, enquiry: EnquiryDto,
  testimonials: TestimonialsDto, cta: CtaDto, floor_plans: FloorPlansDto, listings: ListingsDto, brochure: BrochureDto,
  countdown: CountdownDto, text: TextDto, logos: LogosDto, team: TeamDto, units: UnitsDto, features: FeaturesDto, developer: DeveloperDto,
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
  @IsOptional() @IsIn(LANDING_FONTS) bodyFont?: LandingFont;
  @IsOptional() @IsBoolean() mobileBar?: boolean;
  @IsOptional() @IsString() @MaxLength(L.whatsappText) whatsappText?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsPhone() whatsapp?: string;
  @IsOptional() @IsIn(BUTTON_SHAPES) buttonShape?: ButtonShape;
  @IsOptional() @ValidateNested() @Type(() => HeaderButtonDto) headerButton?: HeaderButtonDto;
}

/** What a property advert has to show; see LandingLegal. */
class LegalDto {
  @IsOptional() @IsString() @MaxLength(L.legalId) permitNumber?: string;
  @IsOptional() @IsMediaUrl() permitQr?: string;
  @IsOptional() @IsString() @MaxLength(160) developer?: string;
  @IsOptional() @IsString() @MaxLength(L.legalId) projectNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) escrowAccount?: string;
  @IsOptional() @IsString() @MaxLength(L.legalId) orn?: string;
  @IsOptional() @IsString() @MaxLength(L.disclaimer) disclaimer?: string;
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

const PagePath = () => apply(
  Matches(new RegExp(`^${LANDING_PAGE_PATH_PATTERN}$`), { message: '$property must be one lower-case name like thank-you or privacy' }),
  MaxLength(60),
);

class SubPageDto {
  @Matches(new RegExp(`^${SECTION_ID_PATTERN}$`), { message: 'id must be 6 to 24 lower-case letters and digits' }) id!: string;
  @PagePath() @IsNotIn(LANDING_RESERVED_PATHS, { message: 'path is used by the website itself; choose another name' }) path!: string;
  @IsString() @Length(1, L.heading) title!: string;
  @IsOptional() @IsIn(LANDING_LANGUAGES) language?: LandingLanguage;
  @IsOptional() @ValidateNested() @Type(() => SeoDto) seo?: SeoDto;
  @IsArray() @ArrayMaxSize(L.sections) @ValidateNested({ each: true }) @Type(() => SectionDto) sections!: SectionDto[];
}

class AfterEnquiryDto {
  /** An extra page's path; checked against the pages at publish. */
  @IsOptional() @PagePath() redirectPath?: string;
}

/** The whole page as the editor sends it. */
export class LandingContentDto {
  @ValidateNested() @Type(() => BrandingDto) branding!: BrandingDto;
  @ValidateNested() @Type(() => SeoDto) seo!: SeoDto;
  @IsOptional() @IsIn(LANDING_LANGUAGES) language?: LandingLanguage;
  @IsOptional() @ValidateNested() @Type(() => LegalDto) legal?: LegalDto;
  @IsOptional() @IsEmail() @MaxLength(LIMITS.email) @LowerCase() enquiryEmail?: string;
  @IsOptional() @ValidateNested() @Type(() => LeadRoutingDto) leads?: LeadRoutingDto;
  @IsOptional() @ValidateNested() @Type(() => PageTrackingDto) tracking?: PageTrackingDto;
  @IsArray() @ArrayMaxSize(L.sections) @ValidateNested({ each: true }) @Type(() => SectionDto) sections!: SectionDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(L.pages) @ValidateNested({ each: true }) @Type(() => SubPageDto) pages?: SubPageDto[];
  @IsOptional() @ValidateNested() @Type(() => AfterEnquiryDto) afterEnquiry?: AfterEnquiryDto;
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
  const page = /pages\.(\d+)/.exec(field);
  const m = /sections\.(\d+)/.exec(field);
  if (page) return `Extra page ${Number(page[1]) + 1}${m ? `, section ${Number(m[1]) + 1}` : ''}: `;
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
  // Section ids are unique across the whole site: the editor and the brochure form find sections by id.
  const seen = new Set<string>();
  const sections = await checkSections(dto.sections, `${prefix}.sections`, seen, fields);
  const paths = new Set<string>();
  const pages: LandingSubPage[] = [];
  for (const [i, pg] of (dto.pages ?? []).entries()) {
    const at = `${prefix}.pages.${i}`;
    if (paths.has(pg.path)) fields.push({ field: `${at}.path`, messages: ['two pages have the same path'] });
    paths.add(pg.path);
    const seo = pg.seo ? clean(pg.seo) : undefined;
    pages.push({ id: pg.id, path: pg.path, title: pg.title, ...(pg.language ? { language: pg.language } : {}), ...(seo && Object.keys(seo).length ? { seo } : {}), sections: await checkSections(pg.sections, `${at}.sections`, seen, fields) });
  }
  if (fields.length) fail(fields);
  const legal = dto.legal ? clean(dto.legal) : undefined;
  const leads = dto.leads ? clean(dto.leads) : undefined;
  return {
    branding: clean(dto.branding),
    seo: clean(dto.seo),
    ...(dto.language ? { language: dto.language } : {}),
    ...(legal && Object.keys(legal).length ? { legal } : {}),
    ...(dto.enquiryEmail ? { enquiryEmail: dto.enquiryEmail } : {}),
    ...(leads && Object.keys(leads).length ? { leads: leads as LandingContent['leads'] } : {}),
    ...(dto.tracking?.off ? { tracking: { off: true } } : {}),
    sections,
    ...(pages.length ? { pages } : {}),
    ...(dto.afterEnquiry?.redirectPath ? { afterEnquiry: { redirectPath: dto.afterEnquiry.redirectPath } } : {}),
  };
}

const clean = <T extends object>(o: T) => JSON.parse(JSON.stringify(o)) as T;

/** Checks one list of sections (the home page's or an extra page's), each against its type's own fields. */
async function checkSections(list: SectionDto[], at: string, seen: Set<string>, fields: FieldError[]): Promise<LandingSection[]> {
  const out: LandingSection[] = [];
  for (const [i, s] of list.entries()) {
    const here = `${at}.${i}`;
    if (seen.has(s.id)) fields.push({ field: `${here}.id`, messages: ['two sections have the same id'] });
    seen.add(s.id);
    const type = s.type as LandingSectionType;
    const data = plainToInstance(SECTION_DTOS[type], s.data);
    const problems = flatten(await validate(data, OPTS), `${here}.data`);
    if (!problems.length && type === 'payment_plan') {
      const steps = (data as PaymentPlanDto).steps;
      const total = Math.round(steps.reduce((sum, p) => sum + p.percent, 0) * 100) / 100;
      if (steps.length && total !== 100) problems.push({ field: `${here}.data.steps`, messages: [`the payment plan must add up to 100% (it adds up to ${total}%)`] });
    }
    fields.push(...problems);
    const style = s.style ? clean(s.style) : undefined;
    out.push({
      id: s.id, type, ...(s.hidden ? { hidden: true } : {}), ...(s.navLabel ? { navLabel: s.navLabel } : {}),
      ...(style && Object.keys(style).length ? { style } : {}), data: clean(data),
    } as LandingSection);
  }
  return out;
}

/** What still has to be filled in before a page can go live. Drafts may be unfinished; live pages may not. */
export function publishProblems(c: LandingContent): FieldError[] {
  const out: FieldError[] = [];
  const visible = c.sections.filter((s) => !s.hidden);
  if (!visible.length) out.push({ field: 'content.sections', messages: ['a page needs at least one section that isn’t hidden'] });
  sectionProblems(c.sections, 'content.sections', '', out);
  (c.pages ?? []).forEach((pg, i) => sectionProblems(pg.sections, `content.pages.${i}.sections`, `${pg.title}: `, out));
  const to = c.afterEnquiry?.redirectPath;
  if (to && !(c.pages ?? []).some((pg) => pg.path === to)) out.push({ field: 'content.afterEnquiry.redirectPath', messages: [`after an enquiry visitors go to /${to}, but there is no extra page at /${to}`] });
  return out;
}

function sectionProblems(sections: LandingSection[], at: string, page: string, out: FieldError[]) {
  sections.forEach((s, i) => {
    if (s.hidden) return;
    const name = `${page}${LANDING_SECTION_INFO[s.type].label} (section ${i + 1})`;
    const here = `${at}.${i}.data`;
    if (s.type === 'video' && !s.data.url) out.push({ field: `${here}.url`, messages: [`${name} needs a video link or an uploaded video`] });
    if (s.type === 'gallery' && !s.data.images.length) out.push({ field: `${here}.images`, messages: [`${name} needs at least one photo`] });
    if ((s.type === 'highlights' || s.type === 'amenities' || s.type === 'faq') && !s.data.items.length) out.push({ field: `${here}.items`, messages: [`${name} is empty`] });
    if (s.type === 'payment_plan' && !s.data.steps.length) out.push({ field: `${here}.steps`, messages: [`${name} has no steps`] });
    if ((s.type === 'testimonials' || s.type === 'logos' || s.type === 'floor_plans' || s.type === 'units' || s.type === 'features') && !s.data.items.length) out.push({ field: `${here}.items`, messages: [`${name} is empty`] });
    if (s.type === 'team' && !s.data.agents.length) out.push({ field: `${here}.agents`, messages: [`${name} has no advisors`] });
    if (s.type === 'brochure' && !s.data.file) out.push({ field: `${here}.file`, messages: [`${name} needs a PDF`] });
    if (s.type === 'countdown' && !s.data.endsAt) out.push({ field: `${here}.endsAt`, messages: [`${name} needs an end date and time`] });
  });
}

export function failPublish(problems: FieldError[]): never {
  throw new BadRequestException({ statusCode: 400, error: 'Bad Request', message: `Not ready to publish: ${problems.map((p) => p.messages.join(', ')).join('; ')}`, errors: problems });
}
