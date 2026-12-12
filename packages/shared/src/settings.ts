/**
 * Per-brokerage settings. Stored as JSON on the tenant and merged over these defaults,
 * so adding a new setting never needs a data migration.
 */
export interface TenantSettings {
  assignment: {
    /** A lead on a listing goes to that listing's agent. */
    useListingAgent: boolean;
    /** A lead for an area goes to the team that covers the area (round-robin inside the team). */
    useAreaTeam: boolean;
    /** What happens when neither rule applies. */
    fallback: 'round_robin' | 'pool';
  };
  noResponse: {
    enabled: boolean;
    /** Minutes the assigned agent has to log a first contact. */
    minutes: number;
    /** Move the lead to the next agent (round-robin) or to the agent's team leader. */
    action: 'next_agent' | 'team_leader';
    /** After this many escalations the lead goes to the team leader / pool instead of bouncing forever. */
    maxEscalations: number;
  };
  pool: {
    /** How many leads one agent may claim from the pool per day. */
    dailyClaimCap: number;
    /** A claimed lead with no activity for this many hours goes back to the pool. 0 = never. */
    returnAfterHours: number;
  };
  duplicates: {
    /** existing_agent: repeat lead goes to whoever already has that person (default). new_assignment: assign as a fresh lead. */
    strategy: 'existing_agent' | 'new_assignment';
    /** Only match leads created within this many days. 0 = any time. */
    matchWindowDays: number;
  };
  agentExit: {
    /** Where a terminated agent's open leads go unless the person terminating picks an agent. */
    onTerminate: 'team_leader' | 'round_robin' | 'pool';
    /** What happens to an agent's open leads while on leave. */
    onLeave: 'keep' | 'team_leader' | 'round_robin';
    /** Stop auto-assigning new leads to agents on leave. */
    pauseAssignmentsOnLeave: boolean;
  };
  listings: {
    requireApproval: boolean;
    /** Fields that must be filled before a listing can be approved. */
    requiredForApproval: string[];
  };
  commission: {
    /** Default share of the brokerage commission paid to agents, in percent. */
    defaultAgentSharePercent: number;
  };
  integrations: {
    /** Optional, never required: agents keep using their own phones. */
    whatsappTracking: boolean;
    callTracking: boolean;
  };
  notifications: {
    /** Send alerts by email as well as in the admin panel (needs EMAIL_PROVIDER set on the server). */
    email: boolean;
    /** Remind an agent this many minutes before a follow-up is due. */
    followUpLeadMinutes: number;
  };
  /**
   * Ad platform conversion tracking. Everything is off until switched on with an ID; the server-side
   * keys (access tokens) are kept apart, in the brokerage's secrets, never in these settings.
   */
  tracking: {
    /** Show the cookie banner; pixels only load after a visitor accepts. */
    consentBanner: boolean;
    meta: { enabled: boolean; pixelId: string; testEventCode: string };
    tiktok: { enabled: boolean; pixelId: string; crmEventSetId: string };
    google: { enabled: boolean; adsId: string; leadLabel: string };
    snapchat: { enabled: boolean; pixelId: string };
    /** Entering one of these stages (by name) counts as a qualified lead. */
    qualifiedStages: string[];
    /** Event names sent to the ad platforms for each step. */
    events: { lead: string; qualified: string; won: string };
  };
}

export const DEFAULT_SETTINGS: TenantSettings = {
  assignment: { useListingAgent: true, useAreaTeam: true, fallback: 'round_robin' },
  noResponse: { enabled: true, minutes: 30, action: 'next_agent', maxEscalations: 3 },
  pool: { dailyClaimCap: 20, returnAfterHours: 72 },
  duplicates: { strategy: 'existing_agent', matchWindowDays: 0 },
  agentExit: { onTerminate: 'team_leader', onLeave: 'keep', pauseAssignmentsOnLeave: true },
  listings: { requireApproval: true, requiredForApproval: ['permitNumber', 'contract.type', 'contract.expiresAt', 'price', 'images'] },
  commission: { defaultAgentSharePercent: 50 },
  integrations: { whatsappTracking: false, callTracking: false },
  notifications: { email: true, followUpLeadMinutes: 15 },
  tracking: {
    consentBanner: true,
    meta: { enabled: false, pixelId: '', testEventCode: '' },
    tiktok: { enabled: false, pixelId: '', crmEventSetId: '' },
    google: { enabled: false, adsId: '', leadLabel: '' },
    snapchat: { enabled: false, pixelId: '' },
    qualifiedStages: ['Viewing', 'Offer'],
    events: { lead: 'Lead', qualified: 'QualifiedLead', won: 'Converted' },
  },
};

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? (T[K] extends unknown[] ? T[K] : DeepPartial<T[K]>) : T[K] };
export type TenantSettingsPatch = DeepPartial<TenantSettings>;

export function mergeSettings(stored: TenantSettingsPatch | null | undefined): TenantSettings {
  const out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as unknown as Record<string, Record<string, unknown>>;
  for (const [section, values] of Object.entries(stored ?? {})) {
    if (!(section in out) || !values || typeof values !== 'object') continue;
    out[section] = { ...out[section], ...(values as Record<string, unknown>) };
  }
  return out as unknown as TenantSettings;
}
