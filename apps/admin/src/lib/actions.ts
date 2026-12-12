import 'server-only';
import { ApiError } from './api';

export interface FormState {
  error?: string;
  ok?: string;
}

/** Runs an API call from a server action and turns failures into a message for the form. */
export async function attempt(fn: () => Promise<unknown>, ok?: string): Promise<FormState> {
  try {
    await fn();
    return { ok };
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message };
    // Let Next's redirect and not-found signals through.
    throw e;
  }
}

export const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
};
export const num = (fd: FormData, key: string) => {
  const v = str(fd, key);
  return v === undefined ? undefined : Number(v.replace(/,/g, ''));
};
export const bool = (fd: FormData, key: string) => fd.get(key) === 'on';
export const list = (fd: FormData, key: string) =>
  (str(fd, key) ?? '')
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter(Boolean);
