import type { HeroAction, LandingBranding, LandingSection } from '@re/shared';

export const digits = (v?: string) => v?.replace(/[^\d]/g, '') || undefined;
export const tel = (v?: string) => (v ? `tel:${v.replace(/[^\d+]/g, '')}` : undefined);

/** Black or white, whichever reads better on a colour (#rrggbb). */
export function onColour(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#111111' : '#ffffff';
}

/** Plain text, with blank lines as paragraph breaks. Nothing typed in the editor can become HTML. */
export function Text({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return <>{text.split(/\n\s*\n/).map((p, i) => <p key={i} className={className}>{p}</p>)}</>;
}

/** The address a section is reached at: the first enquiry form is #enquire (buttons point there), the rest #s-<id>. */
export function anchorOf(s: LandingSection, sections: LandingSection[]) {
  const form = sections.find((x) => x.type === 'enquiry');
  return form && form.id === s.id ? 'enquire' : `s-${s.id}`;
}

/** Where a button goes: WhatsApp, a call, a link, or the page's enquiry form (on this page, or the home page's). */
export function actionHref(action: HeroAction | undefined, link: string | undefined, b: LandingBranding, formOnPage: boolean) {
  if (action === 'whatsapp' && digits(b.whatsapp)) return `https://wa.me/${digits(b.whatsapp)}`;
  if (action === 'call' && b.phone) return tel(b.phone)!;
  if (action === 'link' && link) return link;
  return formOnPage ? '#enquire' : '/#enquire';
}
