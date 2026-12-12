import { CONTENT_TYPES, LIMITS, SLUG_PATTERN } from '@re/shared';
import { ActionForm, Submit } from '@/components/forms';
import { Field } from '@/components/ui';
import { label } from '@/lib/format';
import { saveEntry } from './actions';
import { ProjectFields, type ProjectData } from './project-fields';

export interface Entry { id?: string; type?: string; title?: string; slug?: string; excerpt?: string | null; body?: string | null; coverImage?: string | null; status?: string; position?: number; data?: Record<string, unknown>; seo?: { title?: string; description?: string } }

export const TYPE_HELP: Record<string, string> = {
  page: 'A standalone page such as About or Careers.',
  blog: 'News and advice articles.',
  area_guide: 'What it’s like to live in an area. Shown next to that area’s listings.',
  project: 'An off-plan project page with developer, handover, payment plan, unit types and a brochure.',
  banner: 'A homepage banner. The one called home-hero is the main one.',
  testimonial: 'A quote from a happy client.',
  faq: 'A common question and its answer.',
};

export function EntryForm({ e }: { e: Entry }) {
  return (
    <ActionForm action={saveEntry} className="form cols">
      <input type="hidden" name="id" value={e.id ?? ''} />
      {e.type === 'project' ? <input type="hidden" name="type" value="project" /> : null}
      <Field label="Type">
        <select name="type" defaultValue={e.type ?? 'blog'} disabled={e.type === 'project'}>{CONTENT_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
      </Field>
      <Field label="Status"><select name="status" defaultValue={e.status ?? 'draft'}><option value="draft">Draft</option><option value="published">Published</option></select></Field>
      <Field label="Order" hint="Lower numbers show first."><input name="position" type="number" min={0} max={10000} defaultValue={e.position ?? 0} /></Field>
      <Field label="Title" wide><input name="title" defaultValue={e.title} required maxLength={LIMITS.title} /></Field>
      <Field label="Web address" hint="Made from the title if empty."><input name="slug" defaultValue={e.slug} pattern={SLUG_PATTERN} title="Lower-case words joined by dashes, like dubai-marina-guide" maxLength={LIMITS.title} /></Field>
      <Field label="Cover image link"><input name="coverImage" defaultValue={e.coverImage ?? ''} pattern="(https?://|/)\S+" title="A web address starting with https://" maxLength={500} /></Field>
      <Field label="Summary" wide><textarea name="excerpt" rows={2} maxLength={1000} defaultValue={e.excerpt ?? ''} /></Field>
      <Field label="Body" hint="Plain text. A blank line starts a new paragraph; a line starting with ## is a heading." wide>
        <textarea name="body" rows={14} maxLength={LIMITS.cmsBody} defaultValue={e.body ?? ''} />
      </Field>
      <Field label="Search title" hint="Shown in Google results." name="seo.title"><input name="seoTitle" maxLength={70} defaultValue={e.seo?.title ?? ''} /></Field>
      <Field label="Search description" name="seo.description"><input name="seoDescription" maxLength={160} defaultValue={e.seo?.description ?? ''} /></Field>
      {e.type === 'project' ? (
        <ProjectFields data={e.data as ProjectData} />
      ) : (
      <details className="disclose wide">
        <summary>Extra fields</summary>
        <Field label="Extra fields (JSON)" hint="For banners and projects, for example a button label or a handover date.">
          <textarea name="data" rows={4} defaultValue={e.data && Object.keys(e.data).length ? JSON.stringify(e.data, null, 2) : ''} style={{ fontFamily: 'var(--font-mono)' }} />
        </Field>
      </details>
      )}
      <div className="wide"><Submit>Save</Submit></div>
    </ActionForm>
  );
}
