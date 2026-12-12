import { UPLOAD_RULES, type UploadKind } from '@re/shared';

export interface FileType {
  kind: UploadKind;
  mime: string;
  ext: string;
}

const startsWith = (b: Buffer, bytes: number[], at = 0) => bytes.every((v, i) => b[at + i] === v);
const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString('latin1');

/**
 * Works out what a file really is from its first bytes, ignoring its name and the type the
 * browser claimed. Only the few types the website shows are recognised; anything else
 * (an SVG, an HTML page, a renamed .exe) comes back null and is refused.
 */
export function sniff(b: Buffer): FileType | null {
  if (b.length < 12) return null;
  if (startsWith(b, [0xff, 0xd8, 0xff])) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { kind: 'image', mime: 'image/png', ext: 'png' };
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  if (ascii(b, 0, 5) === '%PDF-') return { kind: 'document', mime: 'application/pdf', ext: 'pdf' };
  if (ascii(b, 4, 8) === 'ftyp' && /^(isom|iso2|mp41|mp42|avc1|M4V |dash)$/.test(ascii(b, 8, 12))) return { kind: 'video', mime: 'video/mp4', ext: 'mp4' };
  return null;
}

/** Returns why a file is refused, or null when it's fine. */
export function problemWith(file: { buffer: Buffer; size: number; mimetype: string }, wanted?: UploadKind): string | null {
  const t = sniff(file.buffer);
  if (!t) return 'This file type isn’t accepted. Upload a JPG, PNG or WebP photo, a PDF, or an MP4 video.';
  if (wanted && t.kind !== wanted) return `This needs ${wanted === 'image' ? 'a photo (JPG, PNG or WebP)' : wanted === 'document' ? 'a PDF' : 'an MP4 video'}.`;
  const rule = UPLOAD_RULES[t.kind];
  if (file.size > rule.maxBytes) return `That file is too big. The limit for this kind of file is ${Math.round(rule.maxBytes / 1024 / 1024)} MB.`;
  // The browser's claimed type must agree with the bytes (catches files renamed to look like something else).
  if (file.mimetype && file.mimetype !== 'application/octet-stream' && file.mimetype !== t.mime && !(t.mime === 'image/jpeg' && file.mimetype === 'image/jpg')) {
    return 'The file’s contents don’t match its type. Save it again as a JPG, PNG, WebP, PDF or MP4 and retry.';
  }
  return null;
}
