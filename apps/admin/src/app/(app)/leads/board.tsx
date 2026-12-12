'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type DragEvent } from 'react';
import { label, when, sourceLabel } from '@/lib/format';
import { moveLeadStage } from './actions';
import { budget, followUpChip, responseChip, type BoardColumn, type LeadCard } from './types';

type Pending = { card: LeadCard; from: string; to: string };
type Message = { tone: 'ok' | 'error'; text: string; dealFor?: LeadCard } | null;

/**
 * The lead board: a column per stage. Cards move by dragging (mouse) or with each card's
 * "Move to" menu, which works with a keyboard, a screen reader and on phones. Moving to a lost
 * stage asks why first; moving to a won stage offers to record the deal.
 */
export function LeadBoard({ columns, showAgent, canRecordDeal, listQuery }: { columns: BoardColumn[]; showAgent: boolean; canRecordDeal: boolean; listQuery: string }) {
  const router = useRouter();
  const [cols, setCols] = useState(columns);
  const [message, setMessage] = useState<Message>(null);
  const [over, setOver] = useState<string | null>(null);
  const [lost, setLost] = useState<Pending | null>(null);
  const [busy, startTransition] = useTransition();
  const dragged = useRef<{ id: string; from: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  // Fresh data from the server (after a move or a filter change) replaces the local copy.
  useEffect(() => setCols(columns), [columns]);
  useEffect(() => {
    if (lost) dialog.current?.showModal();
    else dialog.current?.close();
  }, [lost]);

  const stageName = (id: string) => cols.find((c) => c.id === id)?.name ?? 'the new stage';

  function shift(state: BoardColumn[], card: LeadCard, from: string, to: string) {
    return state.map((c) => {
      if (c.id === from) return { ...c, total: c.total - 1, items: c.items.filter((i) => i.id !== card.id) };
      if (c.id === to) return { ...c, total: c.total + 1, items: [{ ...card, stageId: to }, ...c.items] };
      return c;
    });
  }

  function move(card: LeadCard, from: string, to: string, note?: string) {
    if (from === to) return;
    const target = cols.find((c) => c.id === to);
    if (!target) return;
    if (target.category === 'lost' && !note) {
      setLost({ card, from, to });
      return;
    }
    const before = cols;
    setCols(shift(cols, card, from, to));
    setMessage(null);
    startTransition(async () => {
      const r = await moveLeadStage(card.id, to, note);
      if (r.error) {
        setCols(before);
        setMessage({ tone: 'error', text: `${card.name} wasn't moved. ${r.error}` });
        return;
      }
      setMessage({ tone: 'ok', text: `${card.name} moved to ${target.name}.`, dealFor: r.recordDeal && canRecordDeal ? card : undefined });
      router.refresh();
    });
  }

  function onDrop(e: DragEvent, to: string) {
    e.preventDefault();
    setOver(null);
    const d = dragged.current;
    dragged.current = null;
    if (!d) return;
    const card = cols.find((c) => c.id === d.from)?.items.find((i) => i.id === d.id);
    if (card) move(card, d.from, to);
  }

  return (
    <>
      <p className="sr-only" aria-live="polite">{busy ? 'Saving…' : message?.text ?? ''}</p>
      {message ? (
        <p className={`notice ${message.tone === 'ok' ? 'ok' : 'error'} board-message`} role={message.tone === 'error' ? 'alert' : undefined}>
          {message.text}{' '}
          {message.dealFor ? <Link href={`/deals?leadId=${message.dealFor.id}#record`}>Record the deal</Link> : null}
        </p>
      ) : null}

      <div className="board" aria-busy={busy}>
        {cols.map((col) => (
          <section
            key={col.id}
            className={`board-col ${col.category}${over === col.id ? ' over' : ''}`}
            aria-labelledby={`col-${col.id}`}
            onDragOver={(e) => {
              if (!dragged.current) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'move';
              if (over !== col.id) setOver(col.id);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
            }}
            onDrop={(e) => onDrop(e, col.id)}
          >
            <header>
              <h2 id={`col-${col.id}`}>{col.name}</h2>
              <span className="count" aria-label={`${col.total} leads`}>{col.total}</span>
            </header>
            {col.items.length === 0 ? <p className="board-empty">No leads here. Drag one in, or use a card’s Move to menu.</p> : null}
            <ol>
              {col.items.map((card) => {
                const reply = responseChip(card, col.category === 'open');
                const follow = followUpChip(card.followUpAt);
                const money = budget(card);
                return (
                  <li
                    key={card.id}
                    className="card"
                    draggable
                    onDragStart={(e) => {
                      dragged.current = { id: card.id, from: col.id };
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', card.id);
                    }}
                    onDragEnd={() => {
                      dragged.current = null;
                      setOver(null);
                    }}
                  >
                    <div className="card-head">
                      <Link href={`/leads/${card.id}`} draggable={false}>{card.name}</Link>
                      {card.duplicateOfId ? <span className="chip">repeat</span> : null}
                    </div>
                    <p className="card-meta">
                      {sourceLabel(card.source)}
                      {card.purpose ? ` · ${label(card.purpose)}` : ''}
                      {money ? <span className="sub">{money}</span> : null}
                      {showAgent ? <span className="sub">{card.agentName ?? 'Unassigned'}</span> : null}
                    </p>
                    {reply || follow ? (
                      <p className="card-chips">
                        {reply ? <span className={`chip ${reply.tone}`}>{reply.text}</span> : null}
                        {follow ? <span className={`chip ${follow.tone}`} title={card.followUpNote ?? undefined}>{follow.text}</span> : null}
                      </p>
                    ) : null}
                    <div className="card-foot">
                      <span className="muted">Last activity {when(card.lastActivityAt)}</span>
                      <select
                        aria-label={`Move ${card.name} to`}
                        value={col.id}
                        disabled={busy}
                        onChange={(e) => move(card, col.id, e.target.value)}
                      >
                        {cols.map((c) => <option key={c.id} value={c.id}>{c.id === col.id ? `In ${c.name}` : `Move to ${c.name}`}</option>)}
                      </select>
                    </div>
                  </li>
                );
              })}
            </ol>
            {col.total > col.items.length ? (
              <p className="board-more">
                Showing {col.items.length} of {col.total}. <Link href={`/leads?${listQuery}${listQuery ? '&' : ''}stageId=${col.id}`}>See all in the list</Link>
              </p>
            ) : null}
          </section>
        ))}
      </div>

      <dialog ref={dialog} className="dialog" onClose={() => setLost(null)} aria-labelledby="lost-title">
        {lost ? (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const note = String(new FormData(e.currentTarget).get('note') ?? '').trim();
              if (!note) return;
              const p = lost;
              setLost(null);
              move(p.card, p.from, p.to, note);
            }}
          >
            <h2 id="lost-title">Why was {lost.card.name} lost?</h2>
            <p className="muted">It moves to {stageName(lost.to)}. The reason goes on the lead’s timeline and into the reports.</p>
            <label className="field">
              <span>Reason</span>
              <textarea name="note" required maxLength={2000} rows={3} autoFocus placeholder="Bought through another agency" />
            </label>
            <div className="actions">
              <button type="submit" className="btn primary">Mark as lost</button>
              <button type="button" className="btn" onClick={() => setLost(null)}>Cancel</button>
            </div>
          </form>
        ) : null}
      </dialog>
    </>
  );
}
