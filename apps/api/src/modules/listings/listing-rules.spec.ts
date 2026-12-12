import { DEFAULT_SETTINGS } from '@re/shared';
import { describe, expect, it } from 'vitest';
import { normalizePhone } from '../../common/util.js';
import { canTransition, changedAdvertisedFields, missingForApproval } from './listing-rules.js';

describe('listing approval', () => {
  const required = DEFAULT_SETTINGS.listings.requiredForApproval;
  it('lists every missing field, including nested contract fields and empty image lists', () => {
    expect(missingForApproval({ price: '100', images: [], contract: { type: 'Form A' } }, required)).toEqual(['permitNumber', 'contract.expiresAt', 'images']);
  });
  it('passes a complete listing', () => {
    expect(missingForApproval({ price: '1', images: ['x'], permitNumber: '7', contract: { type: 'Form A', expiresAt: '2027-01-01' } }, required)).toEqual([]);
  });
  it('only allows sensible status moves', () => {
    expect(canTransition('draft', 'pending_approval')).toBe(true);
    expect(canTransition('draft', 'published')).toBe(false);
    expect(canTransition('pending_approval', 'published')).toBe(true);
    expect(canTransition('archived', 'published')).toBe(false);
  });
});

describe('duplicate matching keys', () => {
  it('treats local, international and spaced UAE numbers as the same person', () => {
    expect(normalizePhone('050 123 4567')).toBe('971501234567');
    expect(normalizePhone('+971 50 123 4567')).toBe('971501234567');
    expect(normalizePhone('00971501234567')).toBe('971501234567');
    expect(normalizePhone('12')).toBeNull();
  });
});

describe('changedAdvertisedFields', () => {
  const live = { price: '2450000.00', title: 'Marina view', images: ['/a.svg'], bedrooms: 2, description: 'Nice', community: 'Marina' };
  it('ignores fields sent back unchanged', () => {
    expect(changedAdvertisedFields(live, { price: 2450000, title: 'Marina view', images: ['/a.svg'], bedrooms: 2, community: 'JBR' })).toEqual([]);
  });
  it('flags a real change to an advertised field', () => {
    expect(changedAdvertisedFields(live, { price: 2400000, images: ['/a.svg', '/b.svg'] })).toEqual(['price', 'images']);
  });
});
