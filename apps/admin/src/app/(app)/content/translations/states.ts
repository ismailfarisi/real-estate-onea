export type TranslationState = 'missing' | 'machine' | 'checked' | 'outdated';
export const STATE_TEXT: Record<TranslationState, string> = { missing: 'Not translated', machine: 'Needs a speaker’s check', checked: 'Checked', outdated: 'English has changed' };
/** Borrowed from the listing states' colours. */
export const STATE_TONE: Record<TranslationState, string> = { missing: 'draft', machine: 'pending', checked: 'published', outdated: 'rejected' };
