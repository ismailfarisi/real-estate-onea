import 'server-only';
import { ApiError } from './api';

export interface FormState {
  error?: string;
  ok?: string;
  /** Problems per field name, shown next to each field. */
  fields?: Record<string, string>;
}

/** Runs an API call from a server action and turns failures into a message for the form. */
export async function attempt(fn: () => Promise<unknown>, ok?: string): Promise<FormState> {
  try {
    await fn();
    return { ok };
  } catch (e) {
    // The full message stays at the bottom of the form; fields the API named are also marked in place.
    if (e instanceof ApiError) return { error: e.message, fields: e.fields };
    // Let Next's redirect and not-found signals through.
    throw e;
  }
}

export const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
};
/** A number, or the text as typed when it isn't one, so the API can say what's wrong instead of dropping it. */
export const num = (fd: FormData, key: string) => {
  const v = str(fd, key);
  if (v === undefined) return undefined;
  const n = Number(v.replace(/,/g, ''));
  return (Number.isFinite(n) ? n : v) as number;
};
export const bool = (fd: FormData, key: string) => fd.get(key) === 'on';
export const list = (fd: FormData, key: string) =>
  (str(fd, key) ?? '')
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
/** One entry per line (for links, which may contain commas). */
export const lines = (fd: FormData, key: string) =>
  (str(fd, key) ?? '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
