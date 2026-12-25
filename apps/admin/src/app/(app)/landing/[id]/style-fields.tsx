'use client';

import { LANDING_LIMITS, type LandingSection, type SectionStyle } from '@re/shared';
import { Choice, Segmented, Text, Upload } from './fields';

const BACKGROUNDS: [NonNullable<SectionStyle['background']>, string][] = [
  ['default', 'Usual for this section'], ['plain', 'Page background'], ['alt', 'Tinted'], ['primary', 'Main colour'], ['dark', 'Dark'], ['image', 'Photo'],
];

/** How a section looks and where the menu points to it: background, spacing, alignment and menu label. */
export function StyleFields({ s, set, err }: { s: LandingSection; set: (next: Pick<LandingSection, 'style' | 'navLabel'>) => void; err: (f: string) => string | undefined }) {
  const st = s.style ?? {};
  const put = (k: keyof SectionStyle) => (v: string) => {
    const next = { ...st, [k]: v === '' || (k === 'background' && v === 'default') || (k === 'spacing' && v === 'normal') || (k === 'align' && v === 'left') ? undefined : v };
    if (next.background !== 'image') delete next.image;
    const clean = Object.fromEntries(Object.entries(next).filter(([, x]) => x !== undefined));
    set({ style: Object.keys(clean).length ? clean : undefined, navLabel: s.navLabel });
  };
  return (
    <>
      {s.type !== 'hero' ? <Choice label="Background" value={st.background ?? 'default'} options={BACKGROUNDS} onChange={put('background')} /> : null}
      {st.background === 'image' ? <Upload label="Background photo" value={st.image} onChange={put('image')} hint="Darkened so white text stays readable." error={err('style.image')} /> : null}
      {s.type !== 'hero' ? <Segmented label="Space around" value={st.spacing ?? 'normal'} options={[['compact', 'Less'], ['normal', 'Normal'], ['roomy', 'More']]} onChange={put('spacing')} /> : null}
      <Segmented label="Text" value={st.align ?? 'left'} options={[['left', 'Left'], ['center', 'Centred']]} onChange={put('align')} />
      <Text
        label="In the menu as"
        value={s.navLabel}
        onChange={(v) => set({ style: s.style, navLabel: v || undefined })}
        max={LANDING_LIMITS.navLabel}
        error={err('navLabel')}
        hint="Sections with a menu label appear in the page’s header menu. Leave empty to keep it out."
        placeholder="e.g. Floor plans"
      />
    </>
  );
}
