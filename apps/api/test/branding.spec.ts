/**
 * The website's look and wording as settings: the theme defaults, what an editor may save, that the
 * default look stays what it was, and that nothing in the product carries one client's name.
 */
import { brandingProblems, contrastRatio, headline, endStop, resolveBranding, SITE_VOICES, textOn } from '@re/shared';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEMO_BRANDS } from '../src/database/demo-brands.js';
import { dbUp, useApi } from './helpers.js';

describe('branding rules', () => {
  it('gives a brokerage with nothing saved the original look', () => {
    for (const empty of [undefined, null, {}]) {
      expect(resolveBranding(empty)).toEqual({ theme: 'mono', colors: {}, font: 'jakarta', headingFont: 'jakarta', corners: 'square', headlines: 'statement', wording: 'advisory', hideFromSearch: false, logo: undefined, logoOnDark: undefined, icon: undefined, notice: undefined, languages: [] });
    }
  });

  it('takes a theme’s own fonts, corners and wording until the brokerage chooses', () => {
    expect(resolveBranding({ theme: 'harbour' })).toMatchObject({ font: 'figtree', headingFont: 'figtree', corners: 'soft', headlines: 'plain', wording: 'plain' });
    expect(resolveBranding({ theme: 'harbour', font: 'inter', corners: 'round' })).toMatchObject({ font: 'inter', headingFont: 'inter', corners: 'round' });
    expect(resolveBranding({ font: 'inter', headingFont: 'lora' })).toMatchObject({ font: 'inter', headingFont: 'lora' });
  });

  it('ignores bad values that reached the database some other way', () => {
    expect(resolveBranding({ theme: 'nope' as never, font: 'comic' as never, colors: { brand: 'red;}body{display:none' } })).toMatchObject({ theme: 'mono', font: 'jakarta', colors: {} });
  });

  it('writes headlines in either style from one sentence', () => {
    expect(headline('Know where you’re moving', 'statement')).toBe('Know Where You’re Moving.');
    expect(headline('Speak to an off-plan advisor', 'statement')).toBe('Speak To An Off-Plan Advisor.');
    expect(headline('Ready to make the right move?', 'statement')).toBe('Ready To Make The Right Move?');
    expect(headline('Know where you’re moving', 'plain')).toBe('Know where you’re moving');
    expect(endStop('Canal Residences', 'statement')).toBe('Canal Residences.');
    expect(endStop('Canal Residences.', 'statement')).toBe('Canal Residences.');
  });

  it('refuses colours people couldn’t read', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(textOn('#0b5563')).toBe('#ffffff');
    expect(textOn('#f5c542')).toBe('#111111');
    expect(brandingProblems({ colors: { dark: '#88aacc' } })).toHaveProperty(['colors.dark']);
    expect(brandingProblems({ colors: { ink: '#cccccc' } })).toHaveProperty(['colors.ink']);
    expect(brandingProblems({ colors: { brand: '#fff7e0' } })).toHaveProperty(['colors.brand']);
    expect(brandingProblems({ colors: { paper: '#222222' } })).toHaveProperty(['colors.paper']);
    expect(brandingProblems({ colors: { brand: '#0b5563', dark: '#0a3440', paper: '#ffffff', ink: '#1b2a30', accent: '#d98a1f' } })).toEqual({});
  });

  it('keeps both wordings complete and different', () => {
    const { advisory, plain } = SITE_VOICES;
    expect(Object.keys(plain)).toEqual(Object.keys(advisory));
    for (const k of ['values', 'valuesShort', 'process', 'sellProcess'] as const) {
      expect(plain[k]).toHaveLength(advisory[k].length);
      const words = new Set(advisory[k].map((v) => v.title));
      expect(plain[k].some((v) => words.has(v.title))).toBe(false);
    }
  });
});

describe('no client’s name in the product', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' || e.name === 'dist' || e.name === '.next' ? [] : e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));

  it('code, styles and pictures never name the first client; only its own demo data does', () => {
    const found = ['apps/web/src', 'apps/web/public', 'apps/admin/src', 'apps/api/src', 'packages/shared/src', 'packages/ui']
      .flatMap(files)
      .filter((f) => !/demo-brands\.ts$|database\/seed\.ts$/.test(f) && /\.(tsx?|css|svg|json|html)$/.test(f))
      .filter((f) => /onea/i.test(readFileSync(join(root, f), 'utf8')));
    expect(found.map((f) => relative('.', f))).toEqual([]);
  });

  it('the neutral demo brand is unlike the first client’s in every line', () => {
    const { larkmoor, onea } = DEMO_BRANDS;
    expect(JSON.stringify(larkmoor)).not.toMatch(/onea|right move|beyond transactions|bay square/i);
    expect(larkmoor.branding.theme).not.toBe(resolveBranding(onea.branding).theme);
    expect(larkmoor.branding.hideFromSearch).toBe(true);
    expect(larkmoor.branding.notice).toMatch(/invented/);
  });
});

describe.skipIf(!dbUp)('branding API', () => {
  const h = useApi();

  it('sends the website its look, and the neutral demo by default', async () => {
    const r = await h.api('', 'GET', '/public/demo/site');
    expect(r.body.name).toBe('Larkmoor Homes');
    expect(r.body.branding).toMatchObject({ theme: 'harbour', hideFromSearch: true });
    expect(JSON.stringify(r.body)).not.toMatch(/onea/i);
  });

  it('saves a look, and what is left out goes back to the theme', async () => {
    const branding = { theme: 'harbour', colors: { brand: '#7a2e52' }, corners: 'round', logo: 'https://cdn.example.com/logo.png', wording: 'plain' };
    expect((await h.api('mkt', 'PUT', '/cms/branding', { branding })).status).toBe(200);
    expect((await h.api('', 'GET', '/public/demo/site')).body.branding).toEqual(branding);
    expect((await h.api('mkt', 'PUT', '/cms/branding', { branding: {} })).body.branding).toEqual({});
    const log = await h.q(`select action from audit_logs where action = 'site.branding_updated'`);
    expect(log).toHaveLength(2);
  });

  it('refuses unknown settings, unsafe addresses and unreadable colours, naming each field', async () => {
    const r = await h.api('admin', 'PUT', '/cms/branding', { branding: { theme: 'neon', logo: 'javascript:alert(1)', script: 'x' } });
    expect(r.status).toBe(400);
    expect(r.body.errors.map((e: any) => e.field).sort()).toEqual(['logo', 'script', 'theme']);
    const c = await h.api('admin', 'PUT', '/cms/branding', { branding: { colors: { dark: '#ffffff' } } });
    expect(c.status).toBe(400);
    expect(c.body.errors[0].field).toBe('colors.dark');
    expect((await h.api('sara', 'PUT', '/cms/branding', { branding: {} })).status).toBe(403);
  });
});

describe('landing pages on a coloured or dark background', () => {
  const css = readFileSync(join(import.meta.dirname, '../../web/src/app/(landing)/landing.css'), 'utf8');

  it('keep the message inside a form readable, by setting its background along with its text', () => {
    const forms = [...css.matchAll(/^([^{}\n]*\.form) \{([^}]*--ink-2:[^}]*)\}/gm)];
    expect(forms.length).toBeGreaterThan(1);
    for (const [, selector, body] of forms) {
      const v = (name: string) => new RegExp(`${name}: (#[0-9a-f]{6})`).exec(body)?.[1];
      expect(v('--surface-sunk'), selector).toBeDefined();
      expect(contrastRatio(v('--ink-2')!, v('--surface-sunk')!), selector).toBeGreaterThan(4.5);
    }
  });

  it('keep the photo counter white on its dark label', () => expect(css).toMatch(/\.lp \.swipe-count \{ color: #fff; \}/));
});
