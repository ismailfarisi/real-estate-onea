import { notFound } from 'next/navigation';
import { isExtraLang, LANGS, TRANSLATABLE, type TranslatableEntity } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field, PageHead, Status } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { when } from '@/lib/format';
import { requirePermission } from '@/lib/session';
import { removeTranslation, saveTranslation } from '../../../actions';
import { STATE_TEXT, STATE_TONE, type TranslationState } from '../../../states';

export const metadata = { title: 'Translate' };

const FIELD_TEXT: Record<string, string> = {
  name: 'Name', descriptor: 'What you do', tagline: 'Tagline', promise: 'Promise', address: 'Office address', notice: 'Notice across the top', title: 'Title', description: 'Description', community: 'Community', building: 'Building',
  excerpt: 'Summary', body: 'Text', seoTitle: 'Title for search engines', seoDescription: 'Description for search engines', developer: 'Developer', location: 'Location', handover: 'Handover', bio: 'About',
};
const LONG = ['description', 'body', 'bio', 'excerpt', 'seoDescription'];

interface Item { english: Record<string, string>; fields: Record<string, string>; outdated: string[]; state: TranslationState; checkedAt: string | null; checkedBy: string | null; updatedAt: string | null }

/** One item, English on one side and its translation on the other. */
export default async function TranslatePage({ params }: { params: Promise<{ lang: string; entity: string; id: string }> }) {
  await requirePermission('cms.manage');
  const { lang, entity: e, id } = await params;
  if (!isExtraLang(lang) || !Object.hasOwn(TRANSLATABLE, e)) notFound();
  const entity = e as TranslatableEntity;
  let item: Item;
  try {
    item = await api<Item>(`/translations/${lang}/${entity}/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof ApiError && [400, 404].includes(err.status)) notFound();
    throw err;
  }
  const { name, dir } = LANGS[lang];
  const limits = TRANSLATABLE[entity].fields as Record<string, number>;
  const keys = Object.keys(limits).filter((k) => item.english[k]);
  const hidden = { lang, entity, id };
  return (
    <>
      <PageHead title={item.english.title ?? item.english.name ?? name} intro={item.checkedAt ? `Checked by ${item.checkedBy ?? 'someone who has left'} on ${when(item.checkedAt)}.` : item.updatedAt ? `Last saved ${when(item.updatedAt)}. No speaker has checked it yet, and the website says so on longer texts.` : `Not in ${name} yet, so the website shows the English.`} back={{ href: `/content/translations?lang=${lang}&entity=${entity === 'tenant' ? 'listing' : entity}`, label: `${name} on the website` }}>
        <Status value={STATE_TONE[item.state]} text={STATE_TEXT[item.state]} />
      </PageHead>
      <ActionForm action={saveTranslation}>
        {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        {keys.map((k) => {
          const old = item.outdated.includes(k);
          const long = LONG.includes(k);
          return (
            <section key={k} className="panel form cols">
              <div className="field"><span>{FIELD_TEXT[k] ?? k} in English</span><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{item.english[k]}</p></div>
              <Field label={`${FIELD_TEXT[k] ?? k} in ${name}`} name={k} hint={old ? 'The English changed after this was written, so visitors see the English. Bring it up to date and save.' : undefined}>
                {long
                  ? <textarea name={k} lang={lang} dir={dir} rows={Math.min(18, Math.max(4, Math.ceil(item.english[k].length / 60) + item.english[k].split('\n').length))} maxLength={limits[k]} defaultValue={item.fields[k]} />
                  : <input name={k} lang={lang} dir={dir} maxLength={limits[k]} defaultValue={item.fields[k]} />}
              </Field>
            </section>
          );
        })}
        <label className="check"><input type="checkbox" name="checked" defaultChecked={item.state === 'checked'} /> I speak {name} and I have read all of this text</label>
        <div><Submit>Save {name}</Submit></div>
      </ActionForm>
      {item.updatedAt ? (
        <ActionForm action={removeTranslation} className="section" confirm={`Remove the ${name} and show the English instead?`}>
          {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
          <Submit small variant="danger">Remove the {name}</Submit>
        </ActionForm>
      ) : null}
    </>
  );
}
