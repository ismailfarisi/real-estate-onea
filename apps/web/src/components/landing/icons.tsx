import type { LandingIcon } from '@re/shared';

/** Line icons for "Reasons to buy" and amenities, in the site's own style (1.5px strokes). */
const PATHS: Record<LandingIcon, string> = {
  home: 'M4 11 12 4l8 7v9H4zM10 20v-6h4v6',
  key: 'M8 16a4 4 0 1 1 3-6.6L20 9v4h-3v3h-3v-3h-2.2A4 4 0 0 1 8 16ZM8 12h.01',
  chart: 'M4 20V4M4 20h16M8 16v-4M12 16V9M16 16V6',
  shield: 'M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6zM9 12l2 2 4-4',
  visa: 'M5 3h14v18H5zM12 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM8 17h8',
  tax: 'M6 18 18 6M8 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  sea: 'M3 9c2 0 2-2 4.5-2S10 9 12 9s2-2 4.5-2S19 9 21 9M3 14c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2M3 19c2 0 2-2 4.5-2s2.5 2 4.5 2 2-2 4.5-2 2.5 2 4.5 2',
  view: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  park: 'M12 21v-6M12 15c-4 0-6-2-6-5 0-4 3-7 6-7s6 3 6 7c0 3-2 5-6 5ZM8 21h8',
  school: 'M2 9l10-5 10 5-10 5zM6 11v5c2 2 10 2 12 0v-5',
  metro: 'M6 4h12v12H6zM6 10h12M9 13h.01M15 13h.01M8 16l-2 4M16 16l2 4',
  plane: 'M12 3c1 0 1.5 1 1.5 2v5l7 4v2l-7-2v4l2 2v1l-3.5-1L8.5 21v-1l2-2v-4l-7 2v-2l7-4V5c0-1 .5-2 1.5-2Z',
  shop: 'M5 8h14l1 13H4zM9 11V7a3 3 0 0 1 6 0v4',
  pool: 'M3 17c2 0 2-1.5 4.5-1.500S10 17 12 17s2-1.5 4.5-1.500S19 17 21 17M3 21c2 0 2-1.5 4.5-1.500S10 21 12 21s2-1.5 4.5-1.500S19 21 21 21M8 13V5a2 2 0 0 1 4 0M16 13V5a2 2 0 0 1 4 0M8 9h8',
  gym: 'M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12',
  kids: 'M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM5 11l7 1 7-1M12 12v4M12 16l-4 6M12 16l4 6',
  parking: 'M4 4h16v16H4zM10 17V7h3a3 3 0 0 1 0 6h-3',
  dining: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-3 1-4 5-4 9h4',
  spa: 'M12 20C6 20 3 16 3 11c4 0 7 2 9 5 2-3 5-5 9-5 0 5-3 9-9 9ZM12 14c-2-3-2-7 0-10 2 3 2 7 0 10',
  star: 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.200L12 17l-5.6 3 1.2-6.200L3 9.500l6.3-.8z',
};
export const LineIcon = ({ name }: { name: LandingIcon }) => (
  <svg className="lp-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name] ?? PATHS.star} /></svg>
);

/** The icon an amenity's name calls for, in English or Arabic. */
const WORDS: [RegExp, LandingIcon][] = [
  [/pool|swim|مسبح|سباحة/i, 'pool'], [/gym|fitness|yoga|sport|tennis|padel|رياض|جيم/i, 'gym'], [/kid|child|nursery|أطفال/i, 'kids'], [/park(?:ing)?\b.*(?:cover|space|bay|car)|parking|garage|valet|مواقف/i, 'parking'],
  [/security|cctv|guard|gated|أمن|حراسة/i, 'shield'], [/spa|sauna|steam|jacuzzi|wellness|سبا/i, 'spa'], [/restaurant|dining|café|cafe|bbq|barbecue|مطعم|شواء/i, 'dining'],
  [/retail|shop|mall|supermarket|متاجر|تسوق/i, 'shop'], [/beach|marina|canal|lagoon|sea|water|شاطئ|بحر/i, 'sea'], [/garden|park|green|landscap|jogging|walk|حديقة|حدائق/i, 'park'],
  [/school|library|مدرسة/i, 'school'], [/metro|tram|bus|shuttle|مترو/i, 'metro'], [/view|terrace|balcony|rooftop|sky|إطلالة/i, 'view'], [/smart|key|access|concierge|lobby|reception|ذكي/i, 'key'], [/lounge|residence|cowork|business|maid|kitchen/i, 'home'],
];
export const amenityIcon = (text: string): LandingIcon => WORDS.find(([p]) => p.test(text))?.[1] ?? 'star';
