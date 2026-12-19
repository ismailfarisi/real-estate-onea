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
  /**
   * Sign-in protection: after LOGIN_MAX_FAILURES wrong passwords in a row an account is locked for
   * LOGIN_LOCK_MINUTES (a password reset unlocks it straight away). Reset links last
   * PASSWORD_RESET_MINUTES; invitation links last INVITE_HOURS.
   */
  get accounts() {
    const n = (name: string, fallback: number, min: number, max: number) => {
      const v = Number(process.env[name] ?? fallback);
      if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${name} must be a number from ${min} to ${max}`);
      return v;
    };
    return {
      maxFailures: n('LOGIN_MAX_FAILURES', 8, 3, 50),
      lockMinutes: n('LOGIN_LOCK_MINUTES', 15, 1, 24 * 60),
      resetMinutes: n('PASSWORD_RESET_MINUTES', 30, 5, 24 * 60),
      inviteHours: n('INVITE_HOURS', 72, 1, 24 * 14),
    };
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
  /**
   * Shared secret the website's server sends with its page reads, so they are not rate limited as one
   * visitor. Set the same value as SITE_API_KEY on the website. At least 24 characters.
   */
  get siteApiKey() {
    const k = process.env.SITE_API_KEY ?? '';
    if (k && k.length < 24) throw new Error('SITE_API_KEY must be at least 24 characters');
    return k;
  },
  /** Largest JSON body accepted. Big enough for a 20,000-row lead import. */
  get bodyLimit() {
    return process.env.BODY_LIMIT ?? '8mb';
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
  /**
   * How alert emails are sent: resend, postmark or sendgrid (each over HTTPS with EMAIL_API_KEY),
   * log (written to the server log, for trying things out), or off (default: no emails).
   */
  get email() {
    const provider = process.env.EMAIL_PROVIDER ?? 'off';
    if (!['off', 'log', 'resend', 'postmark', 'sendgrid'].includes(provider)) throw new Error('EMAIL_PROVIDER must be off, log, resend, postmark or sendgrid');
    const from = process.env.EMAIL_FROM ?? '';
    if (['resend', 'postmark', 'sendgrid'].includes(provider) && (!process.env.EMAIL_API_KEY || !from)) throw new Error('EMAIL_API_KEY and EMAIL_FROM are needed to send email');
    return { provider: provider as 'off' | 'log' | 'resend' | 'postmark' | 'sendgrid', apiKey: process.env.EMAIL_API_KEY ?? '', from };
  },
  /** Address of the admin panel, for links in alert emails. */
  get adminUrl() {
    return (process.env.ADMIN_URL ?? 'http://localhost:3001').replace(/\/+$/, '');
  },
  /** Graph API version for Meta's Conversions API and lead fetches. */
  get metaGraphVersion() {
    return process.env.META_GRAPH_VERSION ?? 'v21.0';
  },
  /**
   * Property Finder's Enterprise API. Its documentation is only shared with partners, so the paths are
   * settings: check them against the docs Property Finder gives you before turning the connection on.
   */
  get propertyFinder() {
    return {
      baseUrl: (process.env.PF_API_URL ?? 'https://atlas.propertyfinder.com/v1').replace(/\/+$/, ''),
      tokenPath: process.env.PF_TOKEN_PATH ?? '/auth/token',
      leadPath: process.env.PF_LEAD_PATH ?? '/leads/{id}',
    };
  },
  /**
   * Landing page domains. LANDING_CNAME_TARGET is the host name every landing domain points at with a
   * CNAME record (for example landing.switeaz.com, routed to the website). LANDING_IP is the server's
   * public address, for a bare domain (example.com) whose DNS can't take a CNAME. With
   * CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID set, each domain is also registered as a Cloudflare
   * for SaaS custom hostname, so Cloudflare issues its certificate; without them domains are checked
   * by visiting them over HTTPS.
   */
  get landing() {
    const ip = process.env.LANDING_IP ?? '';
    if (ip && !/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) throw new Error('LANDING_IP must be an IPv4 address like 203.0.113.10');
    const apiToken = process.env.CLOUDFLARE_API_TOKEN ?? '';
    const zoneId = process.env.CLOUDFLARE_ZONE_ID ?? '';
    if (!!apiToken !== !!zoneId) throw new Error('Set both CLOUDFLARE_API_TOKEN and CLOUDFLARE_ZONE_ID, or neither');
    return {
      cnameTarget: (process.env.LANDING_CNAME_TARGET ?? '').trim().toLowerCase().replace(/\.$/, ''),
      ip,
      cloudflare: apiToken ? { apiToken, zoneId, apiUrl: (process.env.CLOUDFLARE_API_URL ?? 'https://api.cloudflare.com/client/v4').replace(/\/+$/, '') } : null,
    };
  },
};
