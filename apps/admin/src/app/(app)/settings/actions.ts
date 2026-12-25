'use server';

import { revalidatePath } from 'next/cache';
import { TYPED_SECRET_KEYS } from '@re/shared';
import { api } from '@/lib/api';
import { attempt, bool, num, str, type FormState } from '@/lib/actions';

export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  const patch = {
    assignment: { useListingAgent: bool(fd, 'useListingAgent'), useAreaTeam: bool(fd, 'useAreaTeam'), fallback: str(fd, 'fallback') },
    noResponse: { enabled: bool(fd, 'nrEnabled'), minutes: num(fd, 'nrMinutes'), action: str(fd, 'nrAction'), maxEscalations: num(fd, 'nrMax') },
    pool: { dailyClaimCap: num(fd, 'dailyClaimCap'), returnAfterHours: num(fd, 'returnAfterHours') },
    duplicates: { strategy: str(fd, 'dupStrategy'), matchWindowDays: num(fd, 'matchWindowDays') },
    agentExit: { onTerminate: str(fd, 'onTerminate'), onLeave: str(fd, 'onLeave'), pauseAssignmentsOnLeave: bool(fd, 'pauseOnLeave') },
    listings: { requireApproval: bool(fd, 'requireApproval'), handoverFilter: bool(fd, 'handoverFilter'), staleAfterDays: num(fd, 'staleAfterDays'), hideAfterDays: num(fd, 'hideAfterDays') },
    commission: { defaultAgentSharePercent: num(fd, 'agentShare') },
    integrations: { whatsappTracking: bool(fd, 'whatsappTracking'), callTracking: bool(fd, 'callTracking') },
  };
  const res = await attempt(() => api('/settings', { method: 'PATCH', body: patch }), 'Settings saved. They apply to the next lead that comes in.');
  revalidatePath('/settings');
  return res;
}

export async function saveStage(_: FormState, fd: FormData): Promise<FormState> {
  const id = str(fd, 'id');
  const body = { name: str(fd, 'name'), category: str(fd, 'category'), position: num(fd, 'position') };
  const res = await attempt(() => api(id ? `/lead-stages/${id}` : '/lead-stages', { method: id ? 'PATCH' : 'POST', body }), 'Stage saved.');
  revalidatePath('/settings');
  return res;
}

export async function removeStage(_: FormState, fd: FormData): Promise<FormState> {
  const res = await attempt(() => api(`/lead-stages/${str(fd, 'id')}`, { method: 'DELETE' }), 'Stage removed. If leads were using it, it was archived instead.');
  revalidatePath('/settings');
  return res;
}

/** Ad platform IDs and alert emails. Each platform is sent whole, since a change replaces it. */
export async function saveTracking(_: FormState, fd: FormData): Promise<FormState> {
  const id = (k: string) => str(fd, k) ?? '';
  const patch = {
    notifications: { email: bool(fd, 'alertEmail'), followUpLeadMinutes: num(fd, 'followUpLeadMinutes') },
    tracking: {
      consentBanner: bool(fd, 'consentBanner'),
      meta: { enabled: bool(fd, 'metaOn'), pixelId: id('metaPixel'), testEventCode: id('metaTest') },
      tiktok: { enabled: bool(fd, 'tiktokOn'), pixelId: id('tiktokPixel'), crmEventSetId: id('tiktokCrm') },
      google: { enabled: bool(fd, 'googleOn'), adsId: id('googleAds'), leadLabel: id('googleLabel') },
      snapchat: { enabled: bool(fd, 'snapOn'), pixelId: id('snapPixel') },
      qualifiedStages: fd.getAll('qualifiedStages').map(String),
      events: { lead: id('evLead'), qualified: id('evQualified'), won: id('evWon') },
    },
  };
  const res = await attempt(() => api('/settings', { method: 'PATCH', body: patch }), 'Saved. The website picks up pixel changes within a few minutes.');
  revalidatePath('/settings');
  return res;
}

/** Keys are write-only: an empty box leaves the saved key as it is; "Remove" deletes it. */
export async function saveSecrets(_: FormState, fd: FormData): Promise<FormState> {
  const body: Record<string, string> = {};
  for (const k of TYPED_SECRET_KEYS) {
    if (bool(fd, `remove.${k}`)) body[k] = '';
    else {
      const v = str(fd, k);
      if (v) body[k] = v;
    }
  }
  if (!Object.keys(body).length) return { error: 'Type a key to save, or tick Remove next to one.' };
  const res = await attempt(() => api('/settings/secrets', { method: 'PUT', body }), 'Keys saved. They are stored encrypted and never shown again.');
  revalidatePath('/settings');
  return res;
}

/** Makes a new key for portals to send leads with. The old one stops working at once. */
export async function newInboundKey(_: FormState, _fd: FormData): Promise<FormState> {
  try {
    const { inboundKey } = await api<{ inboundKey: string }>('/settings/secrets/inbound-key', { method: 'POST' });
    revalidatePath('/settings');
    return { ok: `New key: ${inboundKey}. Copy it now into each portal's lead delivery settings. It won't be shown again, and the old key no longer works.` };
  } catch (e) {
    return attempt(() => Promise.reject(e));
  }
}
