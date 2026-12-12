import { paragraphs } from '@/lib/format';

/** Renders a CMS body (plain text with ## headings). */
export function Body({ text }: { text: string | null | undefined }) {
  return <div className="prose">{paragraphs(text).map((b, i) => ('h' in b ? <h2 key={i}>{b.h}</h2> : <p key={i}>{b.p}</p>))}</div>;
}
