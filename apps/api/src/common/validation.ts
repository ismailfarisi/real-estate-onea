import { BadRequestException, Injectable, type ArgumentMetadata, type PipeTransform, ValidationPipe, type ValidationError } from '@nestjs/common';
import { isMediaUrl, isPhone, LIMITS, PERMIT_PATTERN, SLUG_PATTERN, VIDEO_HOSTS } from '@re/shared';
import { Transform } from 'class-transformer';
import { Matches, registerDecorator, type ValidationArguments, type ValidationOptions } from 'class-validator';

/** One problem with one field, e.g. { field: "price", messages: ["price must not be greater than 10000000000"] }. */
export interface FieldError {
  field: string;
  messages: string[];
}

function flatten(errors: ValidationError[], prefix = ''): FieldError[] {
  const out: FieldError[] = [];
  for (const e of errors) {
    const field = prefix ? `${prefix}.${e.property}` : e.property;
    if (e.constraints) out.push({ field, messages: Object.values(e.constraints) });
    if (e.children?.length) out.push(...flatten(e.children, field));
  }
  return out;
}

const exceptionFactory = (errors: ValidationError[]) => {
  const fields = flatten(errors);
  return new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    message: fields.map((f) => f.messages.join(', ')).join('. '),
    errors: fields,
  });
};

/**
 * Every bad request has the same shape:
 * { statusCode: 400, error: "Bad Request", message: "price must not be …", errors: [{ field, messages }] }
 * Unknown fields in a request body are refused, so a typo or a field someone isn't meant to set never
 * slips through. Unknown query parameters (tracking tags in a shared link, say) are dropped instead.
 */
class StrictValidationPipe extends ValidationPipe {
  private readonly lenient = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true, exceptionFactory });

  override transform(value: unknown, metadata: ArgumentMetadata) {
    return metadata.type === 'query' ? this.lenient.transform(value, metadata) : super.transform(value, metadata);
  }
}

export function strictValidationPipe() {
  return new StrictValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    validationError: { target: false, value: false },
    exceptionFactory,
  });
}

const SKIP_TRIM = /password/i;

function trimDeep(value: unknown, key = ''): unknown {
  if (typeof value === 'string') return SKIP_TRIM.test(key) ? value : value.trim();
  if (Array.isArray(value)) return value.map((v) => trimDeep(v));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, trimDeep(v, k)]));
  }
  return value;
}

/** Trims spaces around every text field in a request body (passwords are left alone). */
@Injectable()
export class TrimPipe implements PipeTransform {
  transform(value: unknown, meta: ArgumentMetadata) {
    return meta.type === 'body' ? trimDeep(value) : value;
  }
}

/** Lower-cases an email so the same person is never two people. */
export const LowerCase = () => Transform(({ value }) => (typeof value === 'string' ? value.toLowerCase() : value));

export function IsPhone(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isPhone',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a phone number with 7 to 15 digits, like +971 50 123 4567`, ...options },
      validator: { validate: (v: unknown) => typeof v === 'string' && isPhone(v) },
    });
}

export const IsSlug = () => Matches(new RegExp(`^${SLUG_PATTERN}$`), { message: '$property must be lower-case words joined by dashes, like dubai-marina-guide' });
export const IsPermit = () => Matches(new RegExp(`^${PERMIT_PATTERN}$`), { message: '$property must be 3 to 60 letters, digits, dashes or slashes' });

/** This number must be at least the one in another field, e.g. budgetMax ≥ budgetMin. */
export function NotLessThan(other: string, options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'notLessThan',
      target: object.constructor,
      propertyName,
      constraints: [other],
      options: { message: `${propertyName} can't be less than ${other}`, ...options },
      validator: {
        validate(v: unknown, args: ValidationArguments) {
          const o = (args.object as Record<string, unknown>)[other];
          return typeof v !== 'number' || typeof o !== 'number' || v >= o;
        },
      },
    });
}

/** This date must come after the date in another field, e.g. a leave's end after its start. */
export function IsAfter(other: string, options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isAfter',
      target: object.constructor,
      propertyName,
      constraints: [other],
      options: { message: `${propertyName} must be after ${other}`, ...options },
      validator: {
        validate(v: unknown, args: ValidationArguments) {
          const o = (args.object as Record<string, unknown>)[other];
          if (typeof v !== 'string' || typeof o !== 'string') return true;
          return new Date(v).getTime() > new Date(o).getTime();
        },
      },
    });
}

/** At least one of these fields must be filled, e.g. a phone or an email for a lead. */
export function OneOf(fields: string[], options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'oneOf',
      target: object.constructor,
      propertyName,
      constraints: fields,
      options: { message: `give at least one of: ${fields.join(', ')}`, ...options },
      validator: {
        validate(_: unknown, args: ValidationArguments) {
          const o = args.object as Record<string, unknown>;
          return fields.some((f) => typeof o[f] === 'string' && (o[f] as string).length > 0);
        },
      },
    });
}

/** Free-form JSON (CMS extra data, site profile) stays small and shallow. */
export function IsSmallJson(maxBytes: number = LIMITS.jsonBytes, maxDepth = 5, options?: ValidationOptions) {
  const depth = (v: unknown): number => (v && typeof v === 'object' ? 1 + Math.max(0, ...Object.values(v as object).map(depth)) : 0);
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isSmallJson',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be an object under ${Math.round(maxBytes / 1000)} KB and ${maxDepth} levels deep`, ...options },
      validator: {
        validate(v: unknown) {
          if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
          return JSON.stringify(v).length <= maxBytes && depth(v) <= maxDepth;
        },
      },
    });
}

/** A web address starting with https:// (or a path on this site starting with /), at most 1000 characters. */
export function IsMediaUrl(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isMediaUrl',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a web address starting with https:// (or a path on this site starting with /)`, ...options },
      validator: { validate: (v: unknown) => typeof v === 'string' && isMediaUrl(v) },
    });
}

/** A video that can be played on the website: YouTube, Vimeo, or an mp4 file uploaded to this site. */
export function isVideoUrl(v: unknown): boolean {
  if (typeof v !== 'string' || !isMediaUrl(v)) return false;
  if (v.startsWith('/')) return /\.mp4$/i.test(v);
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && (VIDEO_HOSTS.includes(u.hostname) || /\.mp4$/i.test(u.pathname));
  } catch {
    return false;
  }
}

export function IsVideoUrl(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isVideoUrl',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a YouTube or Vimeo link, or an uploaded .mp4 file`, ...options },
      validator: { validate: isVideoUrl },
    });
}
