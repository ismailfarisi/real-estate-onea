/**
 * Real calls through a LiveKit server, with a pretend API and pretend speech. They run where one is
 * reachable: LIVEKIT_TEST_URL=ws://127.0.0.1:7880 with the server started as `livekit-server --dev`.
 */
import { AccessToken, AgentDispatchClient } from 'livekit-server-sdk';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { join } from './caller.js';

const url = process.env.LIVEKIT_TEST_URL;
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const SECRET = 'pretend-secret-pretend-secret';

describe.skipIf(!url)('a call through LiveKit', () => {
  let server: Server;
  const workers: ChildProcess[] = [];
  const got: { id: string; what: string; body: { text?: string; turn?: string; end?: string }; key: unknown }[] = [];
  const of = (id: string, what: string) => got.filter((g) => g.id === id && g.what === what);
  let maxSeconds = 60;
  let broken = false;

  const worker = (env: Record<string, string>, port: number) => new Promise<void>((ok, bad) => {
    const w = spawn('node', [here('../dist-test/test/pretend/main.js'), 'start'], { env: { ...process.env, LIVEKIT_URL: url!, LIVEKIT_API_KEY: 'devkey', LIVEKIT_API_SECRET: 'secret', VOICE_AGENT_SECRET: SECRET, API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, VOICE_HEALTH_PORT: String(port), ...env } });
    workers.push(w);
    const see = (d: Buffer) => { if (process.env.TEST_LOG) process.stderr.write(d); if (/registered/i.test(String(d))) ok(); };
    w.stdout.on('data', see);
    w.stderr.on('data', see);
    w.on('exit', (c) => bad(new Error(`The agent stopped: ${c}`)));
  });

  const call = async () => {
    const id = randomUUID();
    const room = `call-${id}`;
    const t = new AccessToken('devkey', 'secret', { identity: `visitor-${id.slice(0, 8)}`, ttl: 120 });
    t.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
    const me = await join(url!, await t.toJwt());
    await new AgentDispatchClient(url!.replace(/^ws/, 'http'), 'devkey', 'secret').createDispatch(room, 'property-voice', { metadata: JSON.stringify({ callId: id }) });
    return { id, me };
  };

  beforeAll(async () => {
    execFileSync('npx', ['tsc', '-p', here('../tsconfig.json'), '--noEmit', 'false', '--outDir', here('../dist-test')], { cwd: here('..') });
    server = createServer((req, res) => {
      let raw = '';
      req.on('data', (d) => (raw += d));
      req.on('end', () => {
        const [, id, what] = /calls\/([^/]+)\/(\w+)/.exec(req.url!)!;
        const body = JSON.parse(raw);
        got.push({ id, what, body, key: req.headers['x-voice-key'] });
        const reply = what === 'open' ? { say: 'Hello, I am a pretend assistant.', language: 'en', maxSeconds, stillThere: 'Still there?', goodbye: 'Bye.', timeUp: 'Time is up.', trouble: 'Something went wrong.' }
          : what === 'heard' ? (/stop/.test(body.text) ? { say: 'We will not call again.', end: 'refused' } : { say: `You said: ${body.text}`, end: null }) : { ok: true };
        res.statusCode = what === 'heard' && broken ? 500 : 200;
        res.setHeader('content-type', 'application/json').end(JSON.stringify(reply));
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  }, 40_000);
  afterAll(() => { workers.forEach((w) => { w.removeAllListeners('exit'); w.kill('SIGKILL'); }); server?.close(); });

  describe('with typed words', () => {
    beforeAll(() => worker({}, 19466), 20_000);

    it('says only what the API gives it, in order, and tells it when the caller leaves', async () => {
      const { id, me } = await call();
      await me.hears(/pretend assistant/);
      await me.type('two bedrooms');
      await me.type('in the marina');
      await me.hears(/You said: in the marina/);
      expect(me.said).toEqual(['Hello, I am a pretend assistant.', 'You said: two bedrooms', 'You said: in the marina']);
      expect(of(id, 'heard').map((g) => g.body)).toEqual([{ text: 'two bedrooms', turn: 't1' }, { text: 'in the marina', turn: 't2' }]);
      expect(got.every((g) => g.key === SECRET)).toBe(true);
      await me.leave();
      await me.until('the end', () => of(id, 'end').length > 0);
      expect(of(id, 'end').map((g) => g.body.end)).toEqual(['caller']);
    }, 30_000);

    it('hangs up when the API says so', async () => {
      const { id, me } = await call();
      await me.hears(/pretend assistant/);
      await me.type('stop calling');
      await me.hears(/will not call again/);
      await me.until('the room to close', me.closed);
      expect(of(id, 'end').map((g) => g.body.end)).toEqual(['refused']);
    }, 30_000);

    it('says so when our side is down, and ends at the time limit', async () => {
      maxSeconds = 4;
      broken = true;
      const { id, me } = await call();
      await me.hears(/pretend assistant/);
      await me.type('hello?');
      await me.hears(/Something went wrong/);
      await me.hears(/Time is up/);
      await me.until('the room to close', me.closed);
      expect(of(id, 'end').map((g) => g.body.end)).toEqual(['time']);
      maxSeconds = 60;
      broken = false;
    }, 30_000);
  });

  it('hears someone speak and answers aloud', async () => {
    workers.splice(0).forEach((w) => { w.removeAllListeners('exit'); w.kill('SIGKILL'); });
    await worker({ PRETEND_SPEECH: 'a flat in the marina' }, 19467);
    const { id, me } = await call();
    await me.until('the opening line, aloud', () => me.sound() > 400);
    await me.hears(/pretend assistant/);
    await new Promise((r) => setTimeout(r, 1000));
    const before = me.sound();
    await me.speak(here('./pretend/caller.wav'));
    await me.hears(/You said: a flat in the marina/);
    await me.until('the answer, aloud', () => me.sound() > before + 300);
    expect(of(id, 'heard')).toHaveLength(1);
    await me.leave();
  }, 60_000);
});
