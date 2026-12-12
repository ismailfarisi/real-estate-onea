import { Injectable } from '@nestjs/common';
import { SECRET_KEYS, SECRET_KEYS_NO_ENDING, type SecretKey, type SecretStatus } from '@re/shared';
import { eq } from 'drizzle-orm';
import { AuditService } from '../../common/audit.service.js';
import { decryptSecret, encryptSecret, newInboundKey } from '../../common/secrets.js';
import { InjectDb, type Db } from '../../database/database.module.js';
import { tenants } from '../../database/schema.js';

/**
 * A brokerage's server-side keys (ad platform tokens, the inbound webhook key), encrypted at rest.
 * Nothing here ever returns a stored key to a browser; only whether it is set.
 */
@Injectable()
export class SecretsService {
  private cache = new Map<string, { value: Partial<Record<SecretKey, string>>; at: number }>();
  private readonly ttlMs = 30_000;

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly audit: AuditService,
  ) {}

  /** The readable keys of a brokerage. For server use only. */
  async all(tenantId: string): Promise<Partial<Record<SecretKey, string>>> {
    const hit = this.cache.get(tenantId);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;
    const [row] = await this.db.select({ secrets: tenants.secrets }).from(tenants).where(eq(tenants.id, tenantId));
    const value: Partial<Record<SecretKey, string>> = {};
    for (const k of SECRET_KEYS) {
      const v = decryptSecret(row?.secrets?.[k]);
      if (v) value[k] = v;
    }
    this.cache.set(tenantId, { value, at: Date.now() });
    return value;
  }

  async get(tenantId: string, k: SecretKey): Promise<string | null> {
    return (await this.all(tenantId))[k] ?? null;
  }

  async status(tenantId: string): Promise<SecretStatus> {
    const all = await this.all(tenantId);
    // The inbound key goes into the portal's settings by hand, so its ending helps match it up.
    return Object.fromEntries(SECRET_KEYS.map((k) => [k, { set: !!all[k], last4: all[k] && !SECRET_KEYS_NO_ENDING.includes(k) ? all[k]!.slice(-4) : null }])) as SecretStatus;
  }

  /** Sets keys; an empty value removes one. */
  async update(tenantId: string, actorId: string, values: Partial<Record<SecretKey, string>>) {
    const [row] = await this.db.select({ secrets: tenants.secrets }).from(tenants).where(eq(tenants.id, tenantId));
    const next = { ...(row?.secrets ?? {}) };
    for (const [k, v] of Object.entries(values)) {
      if (!SECRET_KEYS.includes(k as SecretKey) || v === undefined) continue;
      if (v === '') delete next[k];
      else next[k] = encryptSecret(v);
    }
    await this.db.update(tenants).set({ secrets: next }).where(eq(tenants.id, tenantId));
    this.cache.delete(tenantId);
    // Which keys changed, never their values.
    await this.audit.record({ tenantId, actorId, action: 'settings.secrets_updated', entity: 'tenant', entityId: tenantId, data: { keys: Object.keys(values) } });
    return this.status(tenantId);
  }

  /** Makes a new key for portals and lead forms to send leads with. Shown once; the old one stops working. */
  async rotateInboundKey(tenantId: string, actorId: string) {
    const key = newInboundKey();
    await this.update(tenantId, actorId, { inboundKey: key });
    return key;
  }
}
