'use client';

import { UPLOAD_RULES, type UploadKind } from '@re/shared';
import { useRef, useState } from 'react';
import { FieldError } from './forms';

const ACCEPT: Record<UploadKind | 'any', string> = {
  image: UPLOAD_RULES.image.types.join(','),
  document: UPLOAD_RULES.document.types.join(','),
  video: UPLOAD_RULES.video.types.join(','),
  any: [...UPLOAD_RULES.image.types, ...UPLOAD_RULES.document.types].join(','),
};

/**
 * Links, one per line, that can also be filled by uploading files. Each upload is checked
 * by the API (type from the file's bytes, size limit) and its address added to the list.
 */
export function MediaField({ name, label, hint, kind, multiple = true, defaultValue = [], wide = true }: { name: string; label: string; hint?: string; kind?: UploadKind; multiple?: boolean; defaultValue?: string[]; wide?: boolean }) {
  const [value, setValue] = useState(defaultValue.join('\n'));
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const input = useRef<HTMLInputElement>(null);

  async function send(files: FileList | null) {
    if (!files?.length) return;
    setProblem('');
    const added: string[] = [];
    for (const [i, file] of Array.from(files).entries()) {
      setBusy(`Uploading ${i + 1} of ${files.length}…`);
      const form = new FormData();
      form.append('file', file);
      if (kind) form.append('kind', kind);
      const res = await fetch('/api/media', { method: 'POST', body: form });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProblem(`${file.name}: ${body.message ?? 'upload failed'}`);
        break;
      }
      added.push(body.url);
    }
    if (added.length) setValue((v) => (multiple ? [...v.split('\n').filter(Boolean), ...added].join('\n') : added[0]));
    setBusy('');
    if (input.current) input.current.value = '';
  }

  return (
    <div className={`field${wide ? ' wide' : ''}`}>
      <span>{label}</span>
      {multiple ? (
        <textarea name={name} rows={3} value={value} onChange={(e) => setValue(e.target.value)} />
      ) : (
        <input name={name} value={value} onChange={(e) => setValue(e.target.value)} maxLength={1000} />
      )}
      <div className="upload-row">
        <label className="btn plain small">
          {busy || (multiple ? 'Upload files' : 'Upload a file')}
          <input ref={input} type="file" hidden accept={ACCEPT[kind ?? 'any']} multiple={multiple} disabled={!!busy} onChange={(e) => send(e.target.files)} />
        </label>
        {problem ? <small className="error" role="alert">{problem}</small> : null}
      </div>
      {hint ? <small>{hint}</small> : null}
      <FieldError name={name} />
    </div>
  );
}
