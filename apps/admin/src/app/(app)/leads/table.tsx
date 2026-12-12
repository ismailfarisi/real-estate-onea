'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Status } from '@/components/ui';
import { label, when, sourceLabel } from '@/lib/format';
import { bulkLeads, type BulkInput } from './actions';
import { followUpChip, responseChip, type AgentOption, type LeadCard, type StageOption } from './types';

/**
 * The leads table with a tick box on each row. Ticking leads opens a bar for changing them
 * all at once: move to a stage, give to another agent, or return to the pool.
 */
export function LeadTable({ items, stages, agents, canAssign, showAgent }: { items: LeadCard[]; stages: StageOption[]; agents: AgentOption[]; canAssign: boolean; showAgent: boolean }) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<BulkInput['action']>('stage');
  const [stageId, setStageId] = useState('');
  const [agentId, setAgentId] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  const [busy, startTransition] = useTransition();
  const all = useRef<HTMLInputElement>(null);

  // A new page of results starts with nothing ticked.
  useEffect(() => setPicked(new Set()), [items]);
  const count = picked.size;
  useEffect(() => {
    if (!result?.ok) return;
    const t = setTimeout(() => setResult(null), 6000);
    return () => clearTimeout(t);
  }, [result]);
  useEffect(() => {
    if (all.current) all.current.indeterminate = count > 0 && count < items.length;
  }, [count, items.length]);

  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const lostPicked = action === 'stage' && stages.find((s) => s.id === stageId)?.category === 'lost';

  function apply() {
    setResult(null);
    if (action === 'stage' && !stageId) return setResult({ error: 'Pick the stage to move them to.' });
    if (action === 'reassign' && !agentId) return setResult({ error: 'Pick the agent to give them to.' });
    if (lostPicked && !note.trim()) return setResult({ error: 'Say why these leads were lost.' });
    if (action === 'release' && !window.confirm(`Return ${count} ${count === 1 ? 'lead' : 'leads'} to the pool for any agent to claim?`)) return;
    startTransition(async () => {
      const r = await bulkLeads({ ids: [...picked], action, stageId, agentId, note });
      setResult(r);
      if (!r.error) {
        setPicked(new Set());
        setNote('');
        router.refresh();
      }
    });
  }

  return (
    <>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th className="pick">
                <input
                  ref={all}
                  type="checkbox"
                  aria-label="Select every lead on this page"
                  checked={count > 0 && count === items.length}
                  onChange={(e) => setPicked(e.target.checked ? new Set(items.map((i) => i.id)) : new Set())}
                />
              </th>
              <th>Lead</th><th>Stage</th><th>Source</th>{showAgent ? <th>Agent</th> : null}<th>Next step</th><th>Last activity</th>
            </tr>
          </thead>
          <tbody>
            {items.map((l) => {
              const reply = responseChip(l, l.stageCategory === 'open');
              const follow = followUpChip(l.followUpAt);
              return (
                <tr key={l.id} className={picked.has(l.id) ? 'picked' : undefined}>
                  <td className="pick"><input type="checkbox" aria-label={`Select ${l.name}`} checked={picked.has(l.id)} onChange={() => toggle(l.id)} /></td>
                  <td>
                    <Link href={`/leads/${l.id}`}>{l.name}</Link> {l.duplicateOfId ? <span className="chip">repeat</span> : null}
                    <span className="sub">{l.phone ?? l.email ?? 'No contact details'}</span>
                  </td>
                  <td><Status value={l.stageCategory ?? ''} text={l.stageName} /></td>
                  <td>{sourceLabel(l.source)}{l.purpose ? <span className="sub">{label(l.purpose)}</span> : null}</td>
                  {showAgent ? <td>{l.agentName ?? <span className="muted">Unassigned</span>}</td> : null}
                  <td>
                    {reply ? <span className={`chip ${reply.tone}`}>{reply.text}</span> : null}
                    {follow ? <span className={`chip ${follow.tone}`} title={l.followUpNote ?? undefined}>{follow.text}</span> : null}
                    {!reply && !follow ? <span className="muted">—</span> : null}
                    {follow && l.followUpNote ? <span className="sub">{l.followUpNote}</span> : null}
                  </td>
                  <td className="muted">{when(l.lastActivityAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {count > 0 || result ? (
        <div className="bulk-bar" role="region" aria-label="Change the selected leads">
          {count > 0 ? (
            <>
              <b>{count} selected</b>
              <select aria-label="What to do" value={action} onChange={(e) => setAction(e.target.value as BulkInput['action'])}>
                <option value="stage">Move to a stage</option>
                {canAssign ? <option value="reassign">Give to an agent</option> : null}
                <option value="release">Return to the pool</option>
              </select>
              {action === 'stage' ? (
                <select aria-label="Stage" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                  <option value="">Pick a stage</option>
                  {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              ) : null}
              {action === 'reassign' ? (
                <select aria-label="Agent" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                  <option value="">Pick an agent</option>
                  {agents.map((a) => <option key={a.id} value={a.id}>{a.name}{a.status === 'on_leave' ? ' (on leave)' : ''}</option>)}
                </select>
              ) : null}
              {action !== 'release' ? (
                <input
                  aria-label={lostPicked ? 'Why they were lost' : 'Note (optional)'}
                  placeholder={lostPicked ? 'Why they were lost (needed)' : 'Note (optional)'}
                  value={note}
                  maxLength={2000}
                  onChange={(e) => setNote(e.target.value)}
                />
              ) : null}
              <button type="button" className="btn primary" disabled={busy} onClick={apply}>{busy ? 'Working…' : 'Apply'}</button>
              <button type="button" className="btn ghost" onClick={() => { setPicked(new Set()); setResult(null); }}>Clear</button>
            </>
          ) : null}
          {result?.error ? <p className="notice error" role="alert">{result.error}</p> : null}
          {result?.ok ? <p className="notice ok" role="status">{result.ok}</p> : null}
        </div>
      ) : null}
    </>
  );
}
