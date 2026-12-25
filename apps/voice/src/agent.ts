import { defineAgent, type JobContext, voice } from '@livekit/agents';
import { CallApi, type End, type Opening } from './api.js';
import { models, speechFor } from './speech.js';

/** How long nobody says anything before the assistant asks, and then before it hangs up. */
const QUIET_MS = 20_000;

/**
 * One call. The agent hears a turn, asks our API what to say, and says exactly that: it runs no model of
 * its own, so it can't make anything up.
 */
export async function runCall(ctx: JobContext, api: CallApi, services: (lang: 'en' | 'ar') => Pick<voice.AgentSessionOptions, 'stt' | 'tts'> = (lang) => models(lang, speechFor(lang))) {
  let over = false;
  let ending = false;
  const log = (m: string, e?: unknown) => console.log(`[call ${ctx.room.name ?? ''}] ${m}${e ? `: ${(e as Error).message}` : ''}`);
  const close = async (end: End) => {
    if (over) return;
    over = true;
    await api.end(end);
    log(`ended: ${end}`);
  };
  ctx.addShutdownCallback(() => close('caller'));

  let hello: Opening;
  try {
    hello = await api.open();
  } catch (e) {
    log('not opened', e);
    ctx.shutdown('not opened');
    return;
  }
  const speech = services(hello.language);
  const session = new voice.AgentSession({ ...speech, ...(speech.stt ? {} : { vad: null }), userAwayTimeout: QUIET_MS / 1000 });

  /** Says a line and waits until it has been heard, or was talked over. Without a voice service only the text goes out. */
  const say = async (text: string, allowInterruptions = true) => {
    if (!text) return;
    await session.say(text, { allowInterruptions }).waitForPlayout();
  };
  const hangUp = async (end: End, line?: string) => {
    if (over || ending) return;
    ending = true;
    if (line) await say(line, false).catch(() => undefined);
    await close(end);
    ctx.shutdown(end);
    await ctx.deleteRoom().catch(() => undefined);
  };

  let turns = 0;
  let queue: Promise<void> = Promise.resolve();
  /** One turn at a time, in the order they were said. */
  const turn = (text: string) => {
    const id = `t${++turns}`;
    quiet = 0;
    queue = queue.then(async () => {
      if (over || ending) return;
      try {
        const r = await api.heard(text, id);
        if (r.end) await hangUp(r.end, r.say);
        else void say(r.say);
      } catch (e) {
        log('no reply', e);
        await say(hello.trouble).catch(() => undefined);
      }
    });
    return queue;
  };

  class Assistant extends voice.Agent {
    override async onUserTurnCompleted(_ctx: unknown, message: { textContent?: string }) {
      if (message.textContent?.trim()) void turn(message.textContent);
      throw new voice.StopResponse();
    }
  }

  let quiet = 0;
  session.on(voice.AgentSessionEventTypes.UserStateChanged, (ev) => {
    if (ev.newState !== 'away' || over) return;
    quiet++;
    if (quiet === 1) void say(hello.stillThere);
    else void hangUp('silence', hello.goodbye);
  });

  // They hung up, closed the page or lost their line.
  session.on(voice.AgentSessionEventTypes.Close, () => {
    if (!over) void close('caller').finally(() => ctx.shutdown('caller left'));
  });

  await session.start({
    agent: new Assistant({ instructions: '' }), room: ctx.room,
    // Typed words work too: for someone who can't speak where they are, and for the tests.
    inputOptions: { audioEnabled: !!speech.stt, videoEnabled: false, textEnabled: true, textInputCallback: async (s, ev) => { s.interrupt(); await turn(ev.text); } },
    outputOptions: { audioEnabled: !!speech.tts, transcriptionEnabled: true, syncTranscription: false },
    // Nothing is recorded or sent to LiveKit about what was said.
    record: false,
  });
  await ctx.connect();
  const limit = setTimeout(() => void hangUp('time', hello.timeUp), hello.maxSeconds * 1000);
  ctx.addShutdownCallback(async () => clearTimeout(limit));
  // The opening line says what this is, so it can't be talked over.
  await say(hello.say, false);
}

export default defineAgent({
  entry: async (ctx: JobContext) => {
    const { callId } = JSON.parse(ctx.job.metadata || '{}') as { callId?: string };
    const secret = process.env.VOICE_AGENT_SECRET;
    const url = process.env.API_URL;
    if (!callId || !secret || !url) throw new Error('A call needs its id, API_URL and VOICE_AGENT_SECRET');
    await runCall(ctx, new CallApi({ url, secret, callId }));
  },
});
