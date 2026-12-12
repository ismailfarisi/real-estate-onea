export const LEAD_STAGE_CATEGORIES = ['open', 'won', 'lost'] as const;
export type StageCategory = (typeof LEAD_STAGE_CATEGORIES)[number];

export const DEFAULT_STAGES: { name: string; category: StageCategory }[] = [
  { name: 'New', category: 'open' },
  { name: 'Contacted', category: 'open' },
  { name: 'Viewing', category: 'open' },
  { name: 'Offer', category: 'open' },
  { name: 'Won', category: 'won' },
  { name: 'Lost', category: 'lost' },
];

export const LEAD_SOURCES = ['website', 'property_finder', 'bayut', 'dubizzle', 'meta_ads', 'google_ads', 'referral', 'valuation', 'walk_in', 'import', 'other'] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const PURPOSES = ['sale', 'rent', 'off_plan'] as const;
export type Purpose = (typeof PURPOSES)[number];

export const PROPERTY_TYPES = ['apartment', 'villa', 'townhouse', 'penthouse', 'duplex', 'land', 'office', 'retail', 'warehouse'] as const;
export type PropertyType = (typeof PROPERTY_TYPES)[number];

export const USER_STATUSES = ['active', 'on_leave', 'terminated'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const LISTING_STATUSES = ['draft', 'pending_approval', 'published', 'rejected', 'archived'] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

export const DEAL_STATUSES = ['in_progress', 'agreement_signed', 'completed', 'cancelled'] as const;
export type DealStatus = (typeof DEAL_STATUSES)[number];

export const PAYOUT_STATUSES = ['pending', 'approved', 'paid'] as const;
export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const CONTENT_TYPES = ['page', 'blog', 'area_guide', 'project', 'banner', 'testimonial', 'faq'] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];

export const ACTIVITY_TYPES = [
  'note', 'call', 'whatsapp', 'email', 'meeting', 'viewing',
  'stage_change', 'assigned', 'reassigned', 'escalated', 'returned_to_pool', 'claimed', 'duplicate_received', 'created',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** Activities that count as the agent contacting the lead (stops the no-response timer). */
export const CONTACT_ACTIVITIES: ActivityType[] = ['call', 'whatsapp', 'email', 'meeting', 'viewing'];
