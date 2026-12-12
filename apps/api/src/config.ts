/** Reads and checks environment configuration once at start-up. */
function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

export const config = {
  get databaseUrl() {
    return required('DATABASE_URL', 'postgres://postgres:postgres@localhost:5432/realestate');
  },
  get jwtSecret() {
    const secret = required('JWT_SECRET', process.env.NODE_ENV === 'production' ? undefined : 'dev-only-secret-change-me');
    if (process.env.NODE_ENV === 'production' && secret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
    return secret;
  },
  get jwtExpiresIn() {
    return process.env.JWT_EXPIRES_IN ?? '12h';
  },
  get port() {
    return Number(process.env.API_PORT ?? process.env.PORT ?? 4000);
  },
  get corsOrigins() {
    return (process.env.CORS_ORIGINS ?? 'http://localhost:3000,http://localhost:3001').split(',').map((s) => s.trim());
  },
  get trustProxy() {
    return process.env.TRUST_PROXY ?? 'loopback';
  },
  get jobsEnabled() {
    return (process.env.JOBS_ENABLED ?? 'true') !== 'false';
  },
  /** Where uploaded photos, floor plans, brochures and videos go: "local" (a folder) or "s3" (any S3-compatible store). */
  get storageDriver(): 'local' | 's3' {
    const d = process.env.STORAGE_DRIVER ?? 'local';
    if (d !== 'local' && d !== 's3') throw new Error('STORAGE_DRIVER must be local or s3');
    return d;
  },
  get uploadDir() {
    return process.env.UPLOAD_DIR ?? './uploads';
  },
  /** Public address the files are served from. Local default: this API's /media path. */
  get mediaPublicUrl() {
    return (process.env.MEDIA_PUBLIC_URL ?? `http://localhost:${this.port}/media`).replace(/\/+$/, '');
  },
  get s3() {
    return {
      endpoint: required('S3_ENDPOINT').replace(/\/+$/, ''),
      region: process.env.S3_REGION ?? 'auto',
      bucket: required('S3_BUCKET'),
      accessKeyId: required('S3_ACCESS_KEY_ID'),
      secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
      /** Path-style addressing (endpoint/bucket/key) works with MinIO, R2 and AWS alike. */
      publicUrl: (process.env.S3_PUBLIC_URL ?? '').replace(/\/+$/, ''),
    };
  },
};
