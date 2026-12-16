'use client';

import { createContext, useActionState, useContext, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';

export interface FormState {
  error?: string;
  ok?: string;
  fields?: Record<string, string>;
}

const FieldErrors = createContext<Record<string, string>>({});

/** The API's complaint about one field, shown under it. */
export function FieldError({ name }: { name: string }) {
  const message = useContext(FieldErrors)[name];
  return message ? (
    <small className="field-error" role="alert">
      {message}
    </small>
  ) : null;
}
type Action = (state: FormState, formData: FormData) => Promise<FormState>;

/** A form bound to a server action, with the API's answer shown under it (and hidden while it is sent again, so an old answer never sits beside "Working…"). */
export function ActionForm({ action, children, className = 'form', confirm }: { action: Action; children: ReactNode; className?: string; confirm?: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      <FieldErrors.Provider value={(!pending && state.fields) || {}}>{children}</FieldErrors.Provider>
      {state.error && !pending ? (
        <p className="notice error wide" role="alert">
          {state.error}
        </p>
      ) : null}
      {state.ok && !pending ? (
        <p className="notice ok wide" role="status">
          {state.ok}
        </p>
      ) : null}
    </form>
  );
}

export function Submit({ children, variant = 'primary', small }: { children: ReactNode; variant?: 'primary' | 'accent' | 'danger' | 'plain'; small?: boolean }) {
  const { pending } = useFormStatus();
  const cls = ['btn', variant === 'plain' ? '' : variant, small ? 'small' : ''].filter(Boolean).join(' ');
  return (
    <button type="submit" className={cls} disabled={pending}>
      {pending ? 'Working…' : children}
    </button>
  );
}
