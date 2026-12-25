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

export const LEAD_SOURCES = ['website', 'property_finder', 'bayut', 'dubizzle', 'meta_ads', 'tiktok_ads', 'google_ads', 'snapchat_ads', 'referral', 'valuation', 'walk_in', 'import', 'other'] as const;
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
  'note', 'call', 'whatsapp', 'email', 'meeting', 'viewing', 'chat',
  'stage_change', 'assigned', 'reassigned', 'escalated', 'returned_to_pool', 'claimed', 'duplicate_received', 'created',
  'follow_up_set', 'follow_up_done',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** Activities that count as the agent contacting the lead (stops the no-response timer). */
export const CONTACT_ACTIVITIES: ActivityType[] = ['call', 'whatsapp', 'email', 'meeting', 'viewing', 'chat'];

/** Views of follow-up reminders: missed ones, ones due today (Dubai time), or both. */
export const FOLLOW_UP_VIEWS = ['overdue', 'today', 'due'] as const;
export type FollowUpView = (typeof FOLLOW_UP_VIEWS)[number];

/** Bulk changes an agent or manager can make to many leads at once. */
export const BULK_LEAD_ACTIONS = ['reassign', 'stage', 'release'] as const;
export type BulkLeadAction = (typeof BULK_LEAD_ACTIONS)[number];

/** How furnished a home is. */
export const FURNISHING = ['furnished', 'unfurnished', 'partly'] as const;
export type Furnishing = (typeof FURNISHING)[number];

/** Whether a home is built yet. */
export const COMPLETION_STATUSES = ['ready', 'off_plan'] as const;
export type CompletionStatus = (typeof COMPLETION_STATUSES)[number];

/** How often a rent is quoted. */
export const RENT_FREQUENCIES = ['yearly', 'monthly', 'weekly', 'daily'] as const;
export type RentFrequency = (typeof RENT_FREQUENCIES)[number];

/** Website search: most areas, types and amenities one search can ask for at once. */
export const SEARCH_MAX_CHOICES = 20;

/** What an alert to a staff member is about. */
export const NOTIFICATION_KINDS = ['lead_assigned', 'lead_escalated_to_you', 'lead_escalated_away', 'lead_returned_to_pool', 'follow_up_due', 'chat_waiting', 'chat_handover', 'viewing_requested', 'viewing_changed', 'viewing_soon', 'import_waiting', 'listing_stale', 'investor_waiting'] as const;
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number];
/** Where alerts can go. In-app is always on; WhatsApp is not connected yet. */
export const NOTIFICATION_CHANNELS = ['email', 'whatsapp'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationPrefs = Partial<Record<NotificationChannel, Partial<Record<NotificationKind, boolean>>>>;
/** Email is on for every kind unless the person turns it off; WhatsApp is off. */
export function wantsAlert(prefs: NotificationPrefs | null | undefined, channel: NotificationChannel, kind: NotificationKind) {
  const v = prefs?.[channel]?.[kind];
  return v === undefined ? channel === 'email' : v;
}

/** Ad platforms the brokerage can send conversions to. */
export const AD_PLATFORMS = ['meta', 'tiktok', 'google', 'snapchat'] as const;
export type AdPlatform = (typeof AD_PLATFORMS)[number];
/** The steps of a lead sent back to the ad platforms. */
export const CONVERSION_STEPS = ['lead', 'qualified', 'won'] as const;
export type ConversionStep = (typeof CONVERSION_STEPS)[number];
/** Portals and ad lead forms that can send leads in. */
export const INBOUND_SOURCES = ['property_finder', 'bayut', 'dubizzle', 'meta_ads', 'tiktok_ads'] as const;
export type InboundSource = (typeof INBOUND_SOURCES)[number];
