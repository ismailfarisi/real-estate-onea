import { inference } from '@livekit/agents';

/**
 * Which services listen and speak, by language. The names are LiveKit Inference's (one LiveKit account and
 * bill for both), set in the environment so they can be changed without touching the code. "off" runs
 * without them: typed words in, text out. That is for tests and for trying things without a key.
 */
export interface Speech { stt: string | null; tts: string | null; voice: string | null }

export function speechFor(lang: 'en' | 'ar', env: NodeJS.ProcessEnv = process.env): Speech {
  const get = (name: string, fallback: string) => {
    const v = env[`VOICE_${name}_${lang.toUpperCase()}`] ?? env[`VOICE_${name}`] ?? fallback;
    return v === 'off' || v === '' ? null : v;
  };
  return { stt: get('STT', 'deepgram/nova-3'), tts: get('TTS', 'cartesia/sonic-3.5'), voice: get('TTS_VOICE', '') };
}

/** Builds the services for a session. */
export function models(lang: 'en' | 'ar', s: Speech) {
  return {
    ...(s.stt ? { stt: new inference.STT({ model: s.stt as never, language: lang as never }) } : {}),
    ...(s.tts ? { tts: new inference.TTS({ model: s.tts as never, language: lang as never, ...(s.voice ? { voice: s.voice } : {}) }) } : {}),
  };
}
