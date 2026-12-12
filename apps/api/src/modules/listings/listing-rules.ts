/** Pure listing rules (no database), easy to test. */
export interface ApprovalCheckable {
  [key: string]: unknown;
}

/** Fields named in settings (dot paths like "contract.expiresAt") that are still empty. */
export function missingForApproval(listing: ApprovalCheckable, required: string[]): string[] {
  return required.filter((path) => {
    const value = path.split('.').reduce<unknown>((obj, key) => (obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : undefined), listing);
    if (value === null || value === undefined || value === '') return true;
    if (Array.isArray(value)) return value.length === 0;
    return false;
  });
}

const TRANSITIONS: Record<string, string[]> = {
  draft: ['pending_approval', 'archived'],
  pending_approval: ['published', 'rejected', 'draft', 'archived'],
  rejected: ['pending_approval', 'draft', 'archived'],
  published: ['pending_approval', 'archived'],
  archived: ['draft'],
};

export function canTransition(from: string, to: string): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

/** Fields an agent changing a live listing would send it back for approval (they change what is advertised). */
export const RE_APPROVAL_FIELDS = ['price', 'purpose', 'title', 'description', 'images', 'permitNumber', 'bedrooms', 'sizeSqft', 'propertyType', 'videoUrl', 'tourUrl', 'floorPlans'];

/** Advertised fields whose value really changes (the admin form sends every field, changed or not). */
export function changedAdvertisedFields(current: Record<string, unknown>, dto: Record<string, unknown>): string[] {
  const same = (a: unknown, b: unknown) => {
    if (a === undefined) return true;
    if (typeof a === 'number' || typeof b === 'number') return b !== null && b !== undefined && Number(a) === Number(b);
    if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
    return (a ?? null) === (b ?? null);
  };
  return RE_APPROVAL_FIELDS.filter((k) => k in dto && !same(dto[k], current[k]));
}
