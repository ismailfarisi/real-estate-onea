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
};
