import type { IconName } from '@/lib/nav';

/** Line icons for the admin frame: 24-unit grid, drawn in the current text colour. Decorative; the label carries the meaning. */
const PATHS: Record<IconName, React.ReactNode> = {
  dashboard: <><rect x="3.5" y="3.5" width="7" height="8" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="5" rx="1.5" /><rect x="13.5" y="11.5" width="7" height="9" rx="1.5" /><rect x="3.5" y="14.5" width="7" height="6" rx="1.5" /></>,
  alerts: <><path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  leads: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" /></>,
  pool: <><path d="M4 14h4l1.5 3h5L16 14h4" /><path d="M4 14 6.5 5.5h11L20 14v5.5H4z" /></>,
  listings: <><path d="M4 10.5 12 4l8 6.5" /><path d="M6 9v11h12V9" /><path d="M10 20v-5.5h4V20" /></>,
  deals: <><path d="M4 12.5 9 17.5 20 6.5" /></>,
  people: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5" /><path d="M15.5 5.8a3 3 0 0 1 0 5.4M17 14.8c1.9.5 3.1 1.9 3.5 4.2" /></>,
  content: <><path d="M5 4.5h10l4 4v11H5z" /><path d="M15 4.5v4h4M8.5 12.5h7M8.5 16h5" /></>,
  landing: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 8.5h17M7 12h6M7 15.5h4M15.5 12h1.5v3.5h-1.5z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.2M12 18.3v2.2M20.5 12h-2.2M5.7 12H3.5M18 6l-1.6 1.6M7.6 16.4 6 18M18 18l-1.6-1.6M7.6 7.6 6 6" /></>,
  activity: <><path d="M3.5 12h4l2.5-6 4 12 2.5-6h4" /></>,
  chats: <><path d="M4 5h16v11H9.5L5 20v-4H4z" /><path d="M8 9.5h8M8 12.5h5" /></>,
  viewings: <><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 14.5l2 2 4-4" /></>,
  assistant: <><path d="M12 4v3M6 9.5h12v9H6z" /><path d="M9.5 13v1.5M14.5 13v1.5M3.5 12.5v3M20.5 12.5v3" /></>,
  inventory: <><path d="M4 20V6l7-2.5V20M11 9l9 2.5V20M3 20h18" /><path d="M7 9v.5M7 13v.5M15.5 14v.5M15.5 17v.5" /></>,
  investors: <><path d="M4 19.5h16M6 16l4-5 3.5 3L19 7" /><path d="M15 7h4v4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  search: <><circle cx="11" cy="11" r="6" /><path d="m15.5 15.5 4 4" /></>,
  menu: <><path d="M4 7h16M4 12h16M4 17h16" /></>,
  more: <><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></>,
  'eye-off': <><path d="M10.6 6.1A9.7 9.7 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-2.6 3.3M6.6 7.6C4 9.3 2.5 12 2.5 12S6 18 12 18c1.6 0 3-.4 4.3-1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3.5 3.5l17 17" /></>,
  collapse: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M9.5 4.5v15M15.5 10l-2 2 2 2" /></>,
};

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
