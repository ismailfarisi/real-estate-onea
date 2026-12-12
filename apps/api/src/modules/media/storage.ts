import { createHash, createHmac } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { config } from '../../config.js';

/** Where uploaded files live. The driver is picked by STORAGE_DRIVER. */
export interface Storage {
  /** Stores the bytes under key and returns the public address of the file. */
  put(key: string, body: Buffer, contentType: string): Promise<string>;
}

export class LocalStorage implements Storage {
  constructor(
    private readonly dir: string,
    private readonly publicUrl: string,
  ) {}

  async put(key: string, body: Buffer) {
    const file = this.path(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body, { flag: 'wx' });
    return `${this.publicUrl}/${key}`;
  }

  read(key: string) {
    return readFile(this.path(key));
  }

  private path(key: string) {
    const root = resolve(this.dir);
    const file = resolve(join(root, key));
    if (!file.startsWith(root + '/')) throw new Error('Bad media key');
    return file;
  }
}

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: string | Buffer, data: string) => createHmac('sha256', key).update(data).digest();

/**
 * AWS Signature Version 4 for one request. Written out here (about 30 lines) rather than
 * pulling in the AWS SDK, and checked against AWS's published test vector in media.spec.ts.
 */
export function signV4(req: {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: Buffer | string;
  region: string;
  service: string;
  accessKeyId: string;
  secretAccessKey: string;
  now: Date;
  /** S3 wants the payload hash as a header; the generic test vector doesn't. */
  payloadHeader?: boolean;
}) {
  const amzDate = req.now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const payloadHash = sha256(req.body);
  const headers: Record<string, string> = { ...req.headers, host: req.url.host, 'x-amz-date': amzDate };
  if (req.payloadHeader) headers['x-amz-content-sha256'] = payloadHash;
  const names = Object.keys(headers)
    .map((h) => h.toLowerCase())
    .sort();
  const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, ' ')]));
  const canonicalHeaders = names.map((n) => `${n}:${lower[n]}\n`).join('');
  const signedHeaders = names.join(';');
  const canonicalRequest = [req.method, req.url.pathname, req.url.search.slice(1), canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${day}/${req.region}/${req.service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonicalRequest)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${req.secretAccessKey}`, day), req.region), req.service), 'aws4_request');
  const signature = createHmac('sha256', key).update(toSign).digest('hex');
  return {
    headers: { ...headers, authorization: `AWS4-HMAC-SHA256 Credential=${req.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` } as Record<string, string>,
    signature,
  };
}

/** Any S3-compatible store: AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO… (path-style addressing). */
export class S3Storage implements Storage {
  constructor(private readonly s3: typeof config.s3) {}

  async put(key: string, body: Buffer, contentType: string) {
    const path = [this.s3.bucket, ...key.split('/')].map(encodeURIComponent).join('/');
    const url = new URL(`${this.s3.endpoint}/${path}`);
    const { headers } = signV4({
      method: 'PUT',
      url,
      headers: { 'content-type': contentType, 'cache-control': 'public, max-age=31536000, immutable' },
      body,
      region: this.s3.region,
      service: 's3',
      accessKeyId: this.s3.accessKeyId,
      secretAccessKey: this.s3.secretAccessKey,
      now: new Date(),
      payloadHeader: true,
    });
    const { host: _host, ...send } = headers;
    const res = await fetch(url, { method: 'PUT', headers: send, body });
    if (!res.ok) throw new Error(`Storage refused the upload (${res.status})`);
    return this.s3.publicUrl ? `${this.s3.publicUrl}/${key}` : url.toString();
  }
}

export function makeStorage(): Storage {
  return config.storageDriver === 's3' ? new S3Storage(config.s3) : new LocalStorage(config.uploadDir, config.mediaPublicUrl);
}
