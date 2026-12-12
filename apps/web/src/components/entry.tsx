import { isPlaceholder, paragraphs, stripPlaceholder } from '@/lib/format';

/**
 * Renders a CMS body (plain text with ## headings). A paragraph that starts with "[Placeholder…]"
 * is text the brokerage still has to supply, so it shows in a dashed box labelled Placeholder.
 */
export function Body({ text }: { text: string | null | undefined }) {
  return (
    <div className="prose">
      {paragraphs(text).map((b, i) => ('h' in b ? <h2 key={i}>{b.h}</h2> : isPlaceholder(b.p) ? <p key={i} className="placeholder">{stripPlaceholder(b.p)}</p> : <p key={i}>{b.p}</p>))}
    </div>
  );
}
