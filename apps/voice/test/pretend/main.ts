import { cli, ServerOptions } from '@livekit/agents';
import { fileURLToPath } from 'node:url';

cli.runApp(new ServerOptions({ agent: fileURLToPath(new URL('./agent.js', import.meta.url)), agentName: 'property-voice', numIdleProcesses: 1, host: '127.0.0.1', port: Number(process.env.VOICE_HEALTH_PORT) }));
