'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { UPLOAD_RULES } from '@re/shared';

const ACCEPT = { image: UPLOAD_RULES.image.types.join(','), video: UPLOAD_RULES.video.types.join(','), document: UPLOAD_RULES.document.types.join(',') };
const PLACEHOLDER = { image: 'https://… or upload', video: 'https://www.youtube.com/watch?v=… or upload', document: 'Upload a PDF' };

export type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/**
 * The newest version of a callback. An upload takes a while, and the one it started with would put
 * back the section as it was then, undoing whatever was typed in the meantime.
 */
function useLatest<T>(fn: T) {
  const ref = useRef(fn);
  useEffect(() => { ref.current = fn; });
  return ref;
}

/** Sends one file to the media library. */
async function sendFile(file: File, kind: string): Promise<{ url?: string; problem?: string }> {
  const form = new FormData();
  form.append('file', file);
  form.append('kind', kind);
  const res = await fetch('/api/media', { method: 'POST', body: form }).catch(() => null);
  if (!res) return { problem: 'Couldn’t reach the server. Check your connection and try again.' };
  const body = await res.json().catch(() => ({}));
  return res.ok && body.url ? { url: body.url } : { problem: body.message ?? 'Upload failed' };
}

/** Uploads several photos at once, one after another, in the order they were picked. */
export function UploadMany({ room, onDone }: { room: number; onDone: (urls: string[]) => void }) {
  const done = useLatest(onDone);
  const [left, setLeft] = useState(0);
  const [problem, setProblem] = useState('');
  async function send(files: File[]) {
    const take = files.slice(0, room);
    const urls: string[] = [];
    const problems: string[] = files.length > room ? [`Only ${room} more fit in this gallery.`] : [];
    setProblem('');
    for (const [i, f] of take.entries()) {
      setLeft(take.length - i);
      const r = await sendFile(f, 'image');
      if (r.url) urls.push(r.url);
      else problems.push(`${f.name}: ${r.problem}`);
    }
    setLeft(0);
    setProblem(problems.join(' '));
    if (urls.length) done.current(urls);
  }
  return (
    <div className="wide">
      <label className="btn small">
        {left ? `Uploading, ${left} to go…` : 'Upload several photos'}
        <input type="file" hidden multiple accept={ACCEPT.image} disabled={!!left || room < 1} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void send(files); }} />
      </label>
      {problem ? <small className="field-error">{problem}</small> : null}
    </div>
  );
}

/** An address field that can also be filled by uploading a file (photo, video or PDF). */
export function Upload({ label, value, onChange, kind = 'image', hint, error }: { label: string; value?: string; onChange: (v: string) => void; kind?: 'image' | 'video' | 'document'; hint?: string; error?: string }) {
  const latest = useLatest(onChange);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function send(file?: File) {
    if (!file) return;
    setBusy(true);
    setProblem('');
    const r = await sendFile(file, kind);
    setBusy(false);
    if (!r.url) return setProblem(r.problem!);
    latest.current(r.url);
  }
  return (
    <div className="field wide">
      <span>{label}</span>
      <div className="lp-upload">
        <input value={value ?? ''} onChange={(e) => onChange(e.target.value)} maxLength={1000} placeholder={PLACEHOLDER[kind]} aria-label={label} />
        <label className="btn small">
          {busy ? 'Uploading…' : 'Upload'}
          <input type="file" hidden accept={ACCEPT[kind]} disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void send(f); }} />
        </label>
        {value ? <button type="button" className="btn ghost small" onClick={() => onChange('')} aria-label={`Clear ${label}`}>✕</button> : null}
      </div>
      {kind === 'image' && value ? /* eslint-disable-next-line @next/next/no-img-element */ <img key={value} className="lp-thumb" src={value} alt="" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}
      {kind === 'document' && value ? <small><a href={value} target="_blank" rel="noopener">Open the file</a></small> : null}
      {hint ? <small>{hint}</small> : null}
      {problem ? <small className="field-error">{problem}</small> : null}
      {error ? <small className="field-error">{error}</small> : null}
    </div>
  );
}

export function Text({ label, value, onChange, max, area, hint, error, wide = true, type = 'text', placeholder, rows = 4 }: {
  label: string; value?: string | number; onChange: (v: string) => void; max: number; area?: boolean; hint?: string; error?: string; wide?: boolean; type?: string; placeholder?: string; rows?: number;
}) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {area ? <textarea value={value ?? ''} maxLength={max} rows={rows} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
        : <input type={type} value={value ?? ''} maxLength={max} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} step={type === 'number' ? 'any' : undefined} />}
      {hint ? <small>{hint}</small> : null}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}

/** A drop-down list. */
export function Choice<T extends string>({ label, value, options, onChange, hint, wide, error }: { label: string; value: T | undefined; options: [T, string][]; onChange: (v: T) => void; hint?: string; wide?: boolean; error?: string }) {
  return (
    <label className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      <select value={value ?? options[0]?.[0]} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {hint ? <small>{hint}</small> : null}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}

/** A row of buttons, one of which is chosen (for short choices like left / centre). */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="lp-seg" role="radiogroup" aria-label={label}>
        {options.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export function Check({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="check wide"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /> {label}</label>;
}

/** Rows of a list (highlights, steps, questions…) with add, remove and move. */
export function Rows<T>({ items, onChange, blank, max, add, render }: { items: T[]; onChange: (v: T[]) => void; blank: T; max: number; add: string; render: (item: T, set: (v: T) => void, i: number) => ReactNode }) {
  const move = (i: number, d: number) => {
    const next = [...items];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    onChange(next);
  };
  return (
    <div className="wide lp-rows">
      {items.map((it, i) => (
        <div className="lp-row" key={i}>
          <div className="lp-row-fields">{render(it, (v) => onChange(items.map((x, k) => (k === i ? v : x))), i)}</div>
          <div className="lp-row-tools">
            <button type="button" className="btn ghost small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
            <button type="button" className="btn ghost small" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
            <button type="button" className="btn ghost small" onClick={() => onChange(items.filter((_, k) => k !== i))} aria-label="Remove">✕</button>
          </div>
        </div>
      ))}
      {items.length < max ? <button type="button" className="btn small" onClick={() => onChange([...items, structuredClone(blank)])}>{add}</button> : null}
    </div>
  );
}

/** A date and time in the browser's time zone, kept as an ISO time with its offset. */
export function DateTime({ label, value, onChange, hint, error }: { label: string; value?: string; onChange: (v: string) => void; hint?: string; error?: string }) {
  const local = (() => {
    const d = value ? new Date(value) : null;
    if (!d || Number.isNaN(d.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  })();
  return (
    <label className="field">
      <span>{label}</span>
      <input type="datetime-local" value={local} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : '')} />
      {hint ? <small>{hint}</small> : null}
      {error ? <small className="field-error">{error}</small> : null}
    </label>
  );
}
