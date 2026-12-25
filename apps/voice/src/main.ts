import { cli, ServerOptions } from '@livekit/agents';
import { fileURLToPath } from 'node:url';

// LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are read by the framework itself.
cli.runApp(new ServerOptions({
  agent: fileURLToPath(new URL('./agent.js', import.meta.url)),
  // Must match VOICE_AGENT in the API (modules/voice/livekit.ts): calls ask for it by name.
  agentName: 'property-voice',
  numIdleProcesses: Number(process.env.VOICE_IDLE_PROCESSES ?? 1),
  host: '127.0.0.1',
  port: Number(process.env.VOICE_HEALTH_PORT ?? 9466),
}));
