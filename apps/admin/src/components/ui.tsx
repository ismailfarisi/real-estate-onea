import Link from 'next/link';
import { isValidElement, type ReactNode } from 'react';
import { FieldError } from './forms';

export function PageHead({ title, intro, back, children }: { title: string; intro?: ReactNode; back?: { href: string; label: string }; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {back ? (
          <Link className="crumb" href={back.href}>
            ← {back.label}
          </Link>
        ) : null}
        <h1>{title}</h1>
        {intro ? <p>{intro}</p> : null}
      </div>
      {children ? <div className="actions">{children}</div> : null}
    </header>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children ? <p>{children}</p> : null}
    </div>
  );
}

const tones: Record<string, string> = {
  published: 'ok', won: 'ok', completed: 'ok', paid: 'ok', active: 'ok',
  pending_approval: 'warn', on_leave: 'warn', approved: 'brand', agreement_signed: 'brand', in_progress: 'brand', open: 'brand',
  rejected: 'danger', lost: 'danger', terminated: 'danger', cancelled: 'danger', archived: '', draft: '', pending: 'warn',
};

export function Status({ value, text }: { value: string; text?: string }) {
  const tone = tones[value] ?? '';
  return <span className={`chip ${tone}`}>{text ?? value.replace(/_/g, ' ')}</span>;
}

export function Field({ label, hint, children, wide, name }: { label: string; hint?: string; children: ReactNode; wide?: boolean; name?: string }) {
  // The input's own name links the field to the API's per-field errors.
  const field = name ?? (isValidElement<{ name?: string }>(children) ? children.props.name : undefined);
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
      {field ? <FieldError name={field} /> : null}
    </label>
  );
}

export function Pager({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className="pager" aria-label="Pages">
      <span>
        {total} in total · page {page} of {pages}
      </span>
      <span className="actions">
        {page > 1 ? (
          <Link className="btn small" href={href(page - 1)}>
            Previous
          </Link>
        ) : null}
        {page < pages ? (
          <Link className="btn small" href={href(page + 1)}>
            Next
          </Link>
        ) : null}
      </span>
    </nav>
  );
}
