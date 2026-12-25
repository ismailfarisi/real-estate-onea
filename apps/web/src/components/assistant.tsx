'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { CHAT_MAX_TEXT, splitLocale } from '@re/shared';
import type { ChatHome, ChatMessage, ChatView } from '@/lib/assistant';
import { beds, price, sqft } from '@/lib/format';
import { useI18n } from '@/lib/i18n/client';
import { reportLead, trackingForForm } from '@/lib/tracking';
import { Call } from './call';
import { Chat, Close, Phone } from './icons';
import Link from './link';

/** How often an open chat looks for new messages, and how often while a reply is with an advisor. */
const POLL_MS = 15_000;
const POLL_WAITING_MS = 4_000;
/** Other parts of the page can open the chat: window.dispatchEvent(new Event(OPEN_CHAT)). */
export const OPEN_CHAT = 're-open-chat';

type Problem = 'busy' | 'message' | 'ended' | 'down';

/** The property assistant's button and window. It says it is automated before anything is typed. */
export function Assistant({ name, brokerage, voice = false }: { name: string; brokerage: string; /** Calls are switched on. */ voice?: boolean }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [calling, setCalling] = useState(false);
  const [ready, setReady] = useState(false);
  const [chat, setChat] = useState<ChatView | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [draft, setDraft] = useState('');
  const { path } = splitLocale(usePathname());
  const listing = /^\/properties\/([a-z0-9-]+)$/.exec(path)?.[1];
  const box = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const reported = useRef(false);
  const title = useId();

  const merge = useCallback((next: ChatView, whole = false) => {
    setChat((was) => (whole || !was ? next : { ...next, messages: [...was.messages, ...next.messages.filter((m) => !was.messages.some((x) => x.n === m.n))] }));
    if (next.lead && !reported.current) { reported.current = true; trackingForForm(); reportLead(); }
  }, []);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_CHAT, show);
    return () => window.removeEventListener(OPEN_CHAT, show);
  }, []);

  // The first time it opens, pick up a chat this visitor already has.
  useEffect(() => {
    if (!open || ready) return;
    void fetch('/api/assistant').then((r) => r.json()).then((r: { chat?: ChatView | null }) => { if (r.chat) { reported.current = r.chat.lead; merge(r.chat, true); } }).catch(() => undefined).finally(() => setReady(true));
  }, [open, ready, merge]);

  const last = chat?.messages.at(-1)?.n ?? 0;
  useEffect(() => {
    if (!open || !chat || pending) return;
    const id = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void fetch(`/api/assistant?after=${last}`).then((r) => r.json()).then((r: { chat?: ChatView | null }) => { if (r.chat) merge(r.chat); }).catch(() => undefined);
    }, chat.waiting || chat.state === 'staff' ? POLL_WAITING_MS : POLL_MS);
    return () => clearInterval(id);
  }, [open, chat, last, pending, merge]);

  useEffect(() => { if (open) box.current?.focus(); }, [open, ready]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [last, pending, open, chat?.waiting]);

  const close = () => { setOpen(false); setCalling(false); button.current?.focus(); };

  const send = async (text: string) => {
    const words = text.trim();
    if (!words || pending) return;
    setPending(words);
    setProblem(null);
    setDraft('');
    try {
      const res = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: words, lang, listing, after: last || undefined, ...(chat ? {} : { tracking: JSON.parse(trackingForForm() || '{}') as object }) }) });
      const r = (await res.json()) as { chat?: ChatView; started?: boolean; error?: Problem };
      if (r.chat) merge(r.chat, r.started);
      else { setProblem(r.error ?? 'down'); setDraft(words); }
    } catch {
      setProblem('down');
      setDraft(words);
    } finally {
      setPending(null);
      box.current?.focus();
    }
  };

  const again = async () => {
    await fetch('/api/assistant', { method: 'DELETE' }).catch(() => undefined);
    setChat(null);
    setProblem(null);
    reported.current = false;
    box.current?.focus();
  };

  const messages = chat?.messages ?? [];
  const choices = !pending && messages.at(-1)?.from !== 'visitor' ? (messages.at(-1)?.choices ?? []) : [];
  const starters = messages.length || pending ? [] : listing ? [t('Tell me about this home'), t('Book a viewing of this home'), t('Show me homes like this')] : [t('I want to buy'), t('I want to rent'), t('Speak to an advisor')];
  const PROBLEMS: Record<Problem, string> = {
    busy: t('That was a lot of messages at once. Please wait a minute and try again.'), message: t('Please keep the message under 1,500 characters.'),
    ended: t('This chat has ended. Send your message again to start a new one.'), down: t('We couldn’t send that. Please try again, or call us.'),
  };

  return (
    <>
      <button ref={button} type="button" className="chat-open" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)}>
        <Chat /><span>{t('Ask our assistant')}</span>
      </button>
      {open ? (
        <section className="chat" role="dialog" aria-labelledby={title} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
          <header>
            <div><h2 id={title}>{name === 'Property assistant' ? t('Property assistant') : name}</h2><p>{t('Automated. An advisor can join at any time.')}</p></div>
            {voice && !calling ? <button type="button" className="icon-btn" onClick={() => setCalling(true)}><Phone />{t('Talk')}<span className="visually-hidden"> {t('to the assistant')}</span></button> : null}
            <button type="button" className="icon-btn" onClick={close} aria-label={t('Close the chat')}><Close /></button>
          </header>
          {calling ? <Call listing={listing} onClose={() => setCalling(false)} /> : <>
          <div className="chat-log" ref={log} role="log" aria-live="polite" aria-busy={!!pending} tabIndex={0}>
            {messages.length === 0 ? <p className="msg assistant">{t('I’m an automated assistant for {brokerage}. Tell me what you’re looking for, like “2 bedrooms in Dubai Marina under 2 million”.', { brokerage })}</p> : null}
            {messages.map((m) => <Message key={m.n} m={m} />)}
            {pending ? <><p className="msg visitor" dir="auto">{pending}</p><p className="msg assistant typing"><span className="visually-hidden">{t('Writing a reply')}</span><i /><i /><i /></p></> : null}
            {!pending && chat?.waiting ? <p className="chat-note">{t('An advisor is checking the reply. It will appear here.')}</p> : null}
            {!pending && !chat?.waiting && chat?.state === 'staff' ? <p className="chat-note">{t('An advisor has this chat now and will reply here.')}</p> : null}
          </div>
          {choices.length || starters.length ? (
            <div className="chat-choices">{(choices.length ? choices : starters).map((c) => <button key={c} type="button" onClick={() => void send(c)}>{c}</button>)}</div>
          ) : null}
          {problem ? <p className="note err" role="alert">{PROBLEMS[problem]}</p> : null}
          <form onSubmit={(e) => { e.preventDefault(); void send(draft); }}>
            <label className="visually-hidden" htmlFor={`${title}-text`}>{t('Your message')}</label>
            <textarea
              id={`${title}-text`} ref={box} rows={1} dir="auto" value={draft} maxLength={CHAT_MAX_TEXT} placeholder={t('Write a message')}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft); } }}
            />
            <button className="btn small" type="submit" disabled={!!pending || !draft.trim()}>{t('Send')}</button>
          </form>
          <footer>
            <span>{t('Chats are saved so our team can help.')} <Link href="/privacy">{t('Privacy notice')}</Link></span>
            {messages.length ? <button type="button" className="text-link" onClick={() => void again()}>{t('Start again')}</button> : null}
          </footer>
          </>}
        </section>
      ) : null}
    </>
  );
}

function Message({ m }: { m: ChatMessage }) {
  const { t } = useI18n();
  return (
    <div className={`turn ${m.from}`}>
      {m.from === 'staff' ? <small>{m.name ?? t('Advisor')}</small> : null}
      <p className={`msg ${m.from}`} dir="auto"><span className="visually-hidden">{m.from === 'visitor' ? t('You wrote:') : m.from === 'staff' ? '' : t('Assistant:')} </span>{m.text}</p>
      {m.homes.length ? <ul className="chat-homes">{m.homes.map((h) => <li key={h.id}><Home h={h} /></li>)}</ul> : null}
    </div>
  );
}

function Home({ h }: { h: ChatHome }) {
  const i = useI18n();
  const { t } = i;
  const facts = [beds(h.bedrooms, i), h.sizeSqft ? sqft(h.sizeSqft, i) : null, h.areaName].filter(Boolean).join(' · ');
  return (
    <article>
      {/* eslint-disable-next-line @next/next/no-img-element -- already sized by the media store */}
      <img src={h.image ?? '/placeholder/1.svg'} alt="" loading="lazy" width={72} height={72} />
      <div>
        <b>{h.live ? price(h.price, h.purpose, h.rentFrequency, i) : t('No longer on our site')}</b>
        {h.live && h.priceWas !== undefined ? <small>{t('The price has changed since this message.')}</small> : null}
        {h.live ? <Link href={`/properties/${h.slug}`}>{h.title}</Link> : <span>{h.title}</span>}
        <small>{facts}</small>
        <small className="mono" dir="ltr">{h.reference}</small>
        <Reasons why={h.why} but={h.but} />
      </div>
    </article>
  );
}

/** Why a home fits, and what is different from what they asked for. */
export function Reasons({ why, but }: { why: string[]; but: string[] }) {
  const { t } = useI18n();
  if (!why.length && !but.length) return null;
  return (
    <ul className="reasons">
      {why.map((w) => <li key={w}>{w}</li>)}
      {but.map((b) => <li key={b} className="but"><span className="visually-hidden">{t('Different:')} </span>{b}</li>)}
    </ul>
  );
}
