import Link from 'next/link';
import { CORNERS, EXTRA_LANGS, HEADLINE_STYLES, LANGS, resolveBranding, SITE_FONT_LABELS, SITE_FONTS, SITE_THEMES, SITE_VOICES, textOn, THEME_DEFAULTS, WORDINGS, type Branding } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { MediaField } from '@/components/media-field';
import { Field, PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { requirePermission } from '@/lib/session';
import { saveBranding, saveLegal } from '../actions';

export const metadata = { title: 'Look and wording' };

const THEME_TEXT: Record<string, string> = { mono: 'Mono: black and white, square, spaced capitals', harbour: 'Harbour: light header, one colour, soft corners' };
const CORNER_TEXT: Record<string, string> = { square: 'Square', soft: 'Slightly rounded', round: 'Fully rounded' };
const HEADLINE_TEXT: Record<string, string> = { statement: 'Every Word Capitalised, With A Full Stop.', plain: 'Plain sentence, no full stop' };
const WORDING_TEXT: Record<string, string> = { advisory: 'Advisory: consult, strategy, close', plain: 'Plain: what you get and how it works' };
const COLORS: [keyof NonNullable<Branding['colors']>, string, string][] = [
  ['brand', 'Main colour', 'Buttons, links and chosen options.'],
  ['dark', 'Dark colour', 'Footer and dark bands. White text sits on it.'],
  ['accent', 'Highlight', 'Small labels and markers.'],
  ['paper', 'Page background', 'White or a very light shade.'],
  ['ink', 'Text', 'Main text colour.'],
];

export default async function BrandingPage() {
  await requirePermission('cms.manage');
  const site = await api<{ name: string; profile: Record<string, string>; branding: Branding }>('/cms/site');
  const b = site.branding ?? {};
  const now = resolveBranding(b);
  const brand = now.colors.brand ?? THEME_DEFAULTS[now.theme].iconColor;
  const p = site.profile;
  const choose = (name: string, value: string | undefined, all: readonly string[], text: Record<string, string>, fallback: string) => (
    <select name={name} defaultValue={value ?? ''}>
      <option value="">Theme’s own ({text[fallback]})</option>
      {all.map((v) => <option key={v} value={v}>{text[v]}</option>)}
    </select>
  );
  const d = THEME_DEFAULTS[now.theme];
  return (
    <>
      <PageHead title="Look and wording" intro="The public website’s theme, colours, logo and headline copy. Anything left empty uses the theme’s own. The website picks up changes within a minute." back={{ href: '/content', label: 'Website content' }}>
        <a className="btn" href={process.env.WEB_URL ?? 'http://localhost:3000'} target="_blank" rel="noreferrer">Open the website</a>
      </PageHead>

      <section className="panel" aria-label="Now on the website">
        <div className="actions" style={{ alignItems: 'center' }}>
          <span className="btn" style={{ background: brand, borderColor: brand, color: textOn(brand), borderRadius: now.corners === 'square' ? 0 : now.corners === 'soft' ? 8 : 999 }}>Button</span>
          {now.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={now.logo} alt={`${site.name} logo`} style={{ height: 40, width: 'auto' }} />
          ) : <b>{site.name}</b>}
          <span className="muted">{THEME_TEXT[now.theme]}. {now.headlines === 'statement' ? 'Know Where You’re Moving.' : SITE_VOICES[now.wording].guidesTitle}</span>
        </div>
      </section>

      <ActionForm action={saveBranding} className="form">
        <section className="panel">
          <h3>Theme</h3>
          <div className="form cols">
            <Field label="Theme"><select name="theme" defaultValue={now.theme}>{SITE_THEMES.map((t) => <option key={t} value={t}>{THEME_TEXT[t]}</option>)}</select></Field>
            <Field label="Corners">{choose('corners', b.corners, CORNERS, CORNER_TEXT, d.corners)}</Field>
            <Field label="Text font">{choose('font', b.font, SITE_FONTS, SITE_FONT_LABELS, d.font)}</Field>
            <Field label="Heading font">{choose('headingFont', b.headingFont, SITE_FONTS, SITE_FONT_LABELS, now.font)}</Field>
          </div>
        </section>
        <section className="panel">
          <h3>Colours</h3>
          <div className="form cols">
            {COLORS.map(([k, label, hint]) => (
              <Field key={k} label={label} hint={hint} name={`colors.${k}`}><input name={`colors.${k}`} defaultValue={b.colors?.[k]} placeholder="#0b5563" pattern="#[0-9a-fA-F]{6}" title="A colour like #0b5563" maxLength={7} /></Field>
            ))}
          </div>
        </section>
        <section className="panel">
          <h3>Logo</h3>
          <div className="form cols">
            <MediaField name="logo" label="Logo" kind="image" multiple={false} wide={false} defaultValue={b.logo ? [b.logo] : []} hint="Shown in the header. Without one, the name is set as text." />
            <MediaField name="logoOnDark" label="Logo for dark backgrounds" kind="image" multiple={false} wide={false} defaultValue={b.logoOnDark ? [b.logoOnDark] : []} hint="Used in the footer." />
            <MediaField name="icon" label="Browser tab icon" kind="image" multiple={false} wide={false} defaultValue={b.icon ? [b.icon] : []} hint="Square. Without one, the first letter of the name is used." />
          </div>
        </section>
        <section className="panel">
          <h3>Wording</h3>
          <div className="form cols">
            <Field label="Headline copy" hint="The homepage sections, values and steps. The first banner, About page and guides are edited under Website content.">{choose('wording', b.wording, WORDINGS, WORDING_TEXT, d.wording)}</Field>
            <Field label="Headline style">{choose('headlines', b.headlines, HEADLINE_STYLES, HEADLINE_TEXT, d.headlines)}</Field>
            <Field label="Notice across the top" hint="One line on every page. Leave empty for none." wide><input name="notice" defaultValue={b.notice} maxLength={200} /></Field>
            <label className="check wide"><input type="checkbox" name="hideFromSearch" defaultChecked={b.hideFromSearch} /> Keep search engines and AI crawlers away (for a demo, or before the site opens)</label>
          </div>
        </section>
        <section className="panel">
          <h3>Languages</h3>
          <p className="muted" style={{ fontSize: 'var(--text-sm)' }}>English is always there. Each language gets its own addresses, like /ar/buy, and a link in the header.</p>
          {EXTRA_LANGS.map((l) => <label key={l} className="check"><input type="checkbox" name={`lang.${l}`} defaultChecked={now.languages.includes(l)} /> {LANGS[l].name}</label>)}
          <p className="notice" style={{ fontSize: 'var(--text-sm)' }}>The website’s own Arabic wording (menus, buttons, forms) was written by software. Have an Arabic speaker read the site before you open it. Your listings, areas and pages are translated under <Link href="/content/translations">Other languages</Link>.</p>
        </section>
        <div><Submit>Save look and wording</Submit></div>
      </ActionForm>

      <section className="panel">
        <h3>Legal details</h3>
        <p className="muted" style={{ fontSize: 'var(--text-sm)', marginBottom: 'var(--space-sm)' }}>Fill the marked gaps in the standard privacy notice and terms. To replace those pages altogether, publish pages with the addresses “privacy” and “terms” under Website content. Have a lawyer read both before launch.</p>
        <ActionForm action={saveLegal} className="form cols">
          <Field label="Licensed company name"><input name="legalName" defaultValue={p.legalName} maxLength={200} /></Field>
          <Field label="Trade licence number"><input name="tradeLicence" defaultValue={p.tradeLicence} maxLength={60} /></Field>
          <Field label="Registered address"><input name="registeredAddress" defaultValue={p.registeredAddress} maxLength={200} /></Field>
          <Field label="Email for privacy requests"><input name="privacyEmail" type="email" defaultValue={p.privacyEmail} maxLength={200} /></Field>
          <Field label="Enquiries with no deal are kept for" hint="For example: two years"><input name="retention" defaultValue={p.retention} maxLength={60} /></Field>
          <div className="wide"><Submit variant="plain">Save legal details</Submit></div>
        </ActionForm>
      </section>
    </>
  );
}
