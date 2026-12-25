'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LocalAudioTrack, Room } from 'livekit-client';
import { useI18n } from '@/lib/i18n/client';
import { Phone } from './icons';

type State = 'ready' | 'starting' | 'live' | 'over';
type Problem = 'mic' | 'busy' | 'down';
interface Line { id: string; mine: boolean; text: string }

/** How long to wait for the assistant to pick up. */
const PICK_UP_MS = 15_000;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * A call with the assistant, in the chat window. The calling code (a few hundred kilobytes) loads when
 * the visitor presses the button, and nothing is sent before they allow the microphone.
 */
export function Call({ listing, onClose }: { listing?: string; onClose: () => void }) {
  const { t, lang } = useI18n();
  const [state, setState] = useState<State>('ready');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [muted, setMuted] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const room = useRef<Room | null>(null);
  const mic = useRef<LocalAudioTrack | null>(null);
  const sound = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const gone = useRef(false);

  const stop = useCallback((why?: Problem) => {
    const r = room.current;
    room.current = null;
    mic.current?.stop();
    mic.current = null;
    void r?.disconnect();
    if (gone.current) return;
    if (why) setProblem(why);
    setState((was) => (was === 'live' ? 'over' : why ? 'ready' : was));
  }, []);

  // Closing the window or leaving the page hangs up.
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; stop(); };
  }, [stop]);
  useEffect(() => { button.current?.focus(); }, [state]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [lines]);
  useEffect(() => {
    if (state !== 'live') return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [state]);

  const start = async () => {
    setProblem(null);
    setLines([]);
    setSeconds(0);
    setMuted(false);
    setState('starting');
    try {
      const { createLocalAudioTrack, Room, RoomEvent, Track } = await import('livekit-client');
      try {
        mic.current = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
      } catch {
        return stop('mic');
      }
      if (gone.current) return stop();
      const res = await fetch('/api/assistant/call', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang, listing }) });
      if (!res.ok) return stop(res.status === 429 ? 'busy' : 'down');
      const { url, token } = (await res.json()) as { url: string; token: string };
      if (gone.current) return stop();
      const r = new Room();
      room.current = r;
      let answered = false;
      r.registerTextStreamHandler('lk.transcription', async (reader, who) => {
        const id = reader.info.attributes?.['lk.segment_id'] ?? reader.info.id;
        const mine = who.identity === r.localParticipant.identity;
        let text = '';
        for await (const part of reader) {
          text += part;
          const line = { id, mine, text: text.trim() };
          if (!line.text || gone.current) continue;
          if (!mine) answered = true;
          setLines((was) => (was.some((l) => l.id === id) ? was.map((l) => (l.id === id ? line : l)) : [...was, line]));
        }
      });
      r.on(RoomEvent.TrackSubscribed, (track) => { if (track.kind === Track.Kind.Audio) { answered = true; sound.current?.append(track.attach()); } });
      r.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((el) => el.remove()));
      r.on(RoomEvent.Disconnected, () => { if (room.current === r) stop(answered ? undefined : 'down'); });
      await r.connect(url, token);
      await r.localParticipant.publishTrack(mic.current!, { source: Track.Source.Microphone });
      await r.startAudio().catch(() => undefined);
      if (gone.current || room.current !== r) return stop();
      setState('live');
      setTimeout(() => { if (room.current === r && !answered) { stop('down'); } }, PICK_UP_MS);
    } catch {
      stop('down');
    }
  };

  const mute = async () => {
    const m = mic.current;
    if (!m) return;
    if (muted) await m.unmute(); else await m.mute();
    setMuted(!muted);
  };

  const PROBLEMS: Record<Problem, string> = {
    mic: t('We can’t hear you: this page isn’t allowed to use your microphone. You can allow it in your browser, or write to us instead.'),
    busy: t('All our lines are busy. Please try again in a few minutes, or write to us instead.'),
    down: t('The call didn’t go through. Please try again, or write to us instead.'),
  };

  return (
    <div className="call">
      <div ref={sound} hidden />
      {state === 'ready' ? (
        <div className="call-intro">
          <p>{t('You’ll speak with an automated assistant, not a person. We keep a written copy of what is said so our team can help. We don’t record the sound.')}</p>
          <p>{t('Your browser will ask to use your microphone.')}</p>
        </div>
      ) : (
        <div className="chat-log" ref={log} role="log" aria-live="off" tabIndex={0} aria-label={t('What is said on the call')}>
          {lines.map((l) => <p key={l.id} className={`msg ${l.mine ? 'visitor' : 'assistant'}`} dir="auto"><span className="visually-hidden">{l.mine ? t('You said:') : t('Assistant:')} </span>{l.text}</p>)}
        </div>
      )}
      {problem ? <p className="note err" role="alert">{PROBLEMS[problem]}</p> : null}
      <p className="call-state" role="status">{state === 'starting' ? t('Calling…') : state === 'live' ? t('On the call') : state === 'over' ? t('The call has ended.') : ''}{state === 'live' ? <span aria-hidden="true" dir="ltr"> {clock(seconds)}</span> : null}</p>
      <div className="call-acts">
        {state === 'live' ? (
          <>
            <button type="button" className="btn outline" aria-pressed={muted} onClick={() => void mute()}>{muted ? t('Unmute') : t('Mute')}</button>
            <button ref={button} type="button" className="btn" onClick={() => stop()}>{t('End the call')}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn outline" onClick={onClose}>{t('Write instead')}</button>
            <button ref={button} type="button" className="btn" disabled={state === 'starting'} onClick={() => void start()}><Phone />{state === 'over' ? t('Call again') : t('Start the call')}</button>
          </>
        )}
      </div>
    </div>
  );
}
