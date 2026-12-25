import type { HeroAction, LandingBranding, LandingSection } from '@re/shared';

export const digits = (v?: string) => v?.replace(/[^\d]/g, '') || undefined;
export const tel = (v?: string) => (v ? `tel:${v.replace(/[^\d+]/g, '')}` : undefined);

/** WhatsApp, with the page's own opening message already typed. */
export const waHref = (b: LandingBranding) => (digits(b.whatsapp) ? `https://wa.me/${digits(b.whatsapp)}${b.whatsappText ? `?text=${encodeURIComponent(b.whatsappText)}` : ''}` : undefined);

/** How bright a colour (#rrggbb) reads, 0 to 1 (WCAG relative luminance). */
function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast between two colours, 1 to 21. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}
/** Black or white, whichever reads better on a colour. */
export const onColour = (hex: string) => (contrast('#ffffff', hex) >= Math.min(4.5, contrast('#111111', hex)) ? '#ffffff' : '#111111');

/** Plain text, with blank lines as paragraph breaks and lines starting with "- " as a list. Nothing typed in the editor can become HTML. */
export function Text({ text, className }: { text?: string; className?: string }) {
  if (!text) return null;
  return (
    <>
      {text.split(/\n\s*\n/).flatMap((block, i) => {
        // A block may mix text and list lines: "What you get:" then "- …".
        const parts: { list: boolean; lines: string[] }[] = [];
        for (const line of block.split('\n')) {
          if (!line.trim()) continue;
          const list = /^\s*[-•]\s+/.test(line);
          const last = parts[parts.length - 1];
          if (last && last.list === list) last.lines.push(line);
          else parts.push({ list, lines: [line] });
        }
        return parts.map((p, k) => (p.list ? (
          <ul key={`${i}-${k}`} className={`lp-list${className ? ` ${className}` : ''}`}>{p.lines.map((l, n) => <li key={n}>{l.replace(/^\s*[-•]\s+/, '')}</li>)}</ul>
        ) : (
          <p key={`${i}-${k}`} className={className}>{p.lines.map((l, n) => (n ? [<br key={n} />, l] : l))}</p>
        )));
      })}
    </>
  );
}

/** What buttons point at on the page being shown. home is the home page's address ('' when it is this page). */
export interface Targets { form: boolean; brochure?: string; home: string }

const isForm = (s: LandingSection) => s.type === 'enquiry' || (s.type === 'hero' && s.data.layout === 'form');
export const targetsOf = (sections: LandingSection[], home: string): Targets => ({ form: sections.some(isForm), brochure: sections.find((s) => s.type === 'brochure')?.id, home });

/** The address a section is reached at: the enquiry form is #enquire (buttons point there), the rest #s-<id>. */
export function anchorOf(s: LandingSection, sections: LandingSection[]) {
  const form = sections.find((x) => x.type === 'enquiry') ?? sections.find(isForm);
  return form && form.id === s.id ? 'enquire' : `s-${s.id}`;
}

/** Where a button goes: WhatsApp, a call, a link, the brochure, or the enquiry form (on this page, or the home page's). */
export function actionHref(action: HeroAction | undefined, link: string | undefined, b: LandingBranding, t: Targets) {
  if (action === 'whatsapp' && waHref(b)) return waHref(b)!;
  if (action === 'call' && b.phone) return tel(b.phone)!;
  if (action === 'link' && link) return link;
  if (action === 'brochure' && t.brochure) return `#s-${t.brochure}`;
  return t.form ? '#enquire' : `${t.home}#enquire`;
}
