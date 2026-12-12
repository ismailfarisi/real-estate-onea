import { ActionForm, Submit } from '@/components/forms';
import { PageHead } from '@/components/ui';
import { api } from '@/lib/api';
import { deleteEntry } from '../actions';
import { EntryForm, type Entry } from '../entry-form';
import { requirePermission } from '@/lib/session';

export default async function EntryPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission('cms.manage');
  const { id } = await params;
  const e = await api<Entry & { id: string }>(`/cms/entries/${id}`);
  return (
    <>
      <PageHead title={e.title ?? 'Content'} back={{ href: '/content', label: 'Website content' }}>
        <ActionForm action={deleteEntry} className="" confirm="Delete this for good?">
          <input type="hidden" name="id" value={e.id} />
          <Submit small variant="danger">Delete</Submit>
        </ActionForm>
      </PageHead>
      <section className="panel"><EntryForm e={e} /></section>
    </>
  );
}
