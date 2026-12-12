/**
 * Smaller photos on phones. The work is done by the shared helpers (packages/shared/src/images.ts);
 * this file reads the website's settings: MEDIA_PUBLIC_URL, S3_PUBLIC_URL, IMAGE_HOSTS and IMAGE_ALLOW_LOCAL.
 * In the browser those are empty, so only the site's own files are resized there.
 */
import { DEVICE_SIZES, imageHostsFrom, responsivePic, type Pic } from '@re/shared';

export { DEVICE_SIZES, IMAGE_SIZES } from '@re/shared';
export type { Pic } from '@re/shared';

const env = (): Record<string, string | undefined> => (typeof process === 'undefined' ? {} : process.env);

export const imageHosts = () => imageHostsFrom(env());

/** A photo with a srcset of the given widths (each in DEVICE_SIZES or IMAGE_SIZES). */
export function pic(src: string, widths: number[] = DEVICE_SIZES): Pic {
  return responsivePic(src, widths, { hosts: imageHosts(), allowLocal: env().IMAGE_ALLOW_LOCAL === '1' });
}

export const CARD_WIDTHS = [320, 480, 768];
export const CARD_SIZES = '(max-width: 640px) 100vw, (max-width: 1080px) 50vw, 33vw';
