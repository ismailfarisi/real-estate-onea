import { defineAgent } from '@livekit/agents';
import { runCall } from '../../src/agent.js';
import { CallApi } from '../../src/api.js';
import { PretendEars, PretendMouth } from './speech.js';

export default defineAgent({
  entry: async (ctx) => {
    const { callId } = JSON.parse(ctx.job.metadata) as { callId: string };
    await runCall(ctx, new CallApi({ url: process.env.API_URL!, secret: process.env.VOICE_AGENT_SECRET!, callId }), process.env.PRETEND_SPEECH ? () => ({ stt: new PretendEars([process.env.PRETEND_SPEECH!]), tts: new PretendMouth() }) : () => ({}));
  },
});
