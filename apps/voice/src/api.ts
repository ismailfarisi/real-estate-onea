/** The only thing the agent knows: our own API. It has no database, no AI key and no listings. */
export interface Opening { say: string; language: 'en' | 'ar'; maxSeconds: number; stillThere: string; goodbye: string; timeUp: string; trouble: string }
export type End = 'caller' | 'assistant' | 'time' | 'refused' | 'opted_out' | 'no_answer' | 'error' | 'silence';
export interface Say { say: string; end: End | null }

export class CallApi {
  constructor(private readonly o: { url: string; secret: string; callId: string; fetch?: typeof fetch }) {}

  private async post<T>(what: string, body: unknown, timeoutMs: number, tries = 1): Promise<T> {
    for (let n = 1; ; n++) {
      try {
        const res = await (this.o.fetch ?? fetch)(`${this.o.url}/voice/calls/${this.o.callId}/${what}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-voice-key': this.o.secret }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
        if (res.ok) return (await res.json()) as T;
        // Our own refusals (the call is over, a bad key) don't get better by asking again.
        if (res.status < 500) throw Object.assign(new Error(`${what}: ${res.status}`), { final: true });
        throw new Error(`${what}: ${res.status}`);
      } catch (e) {
        if ((e as { final?: boolean }).final || n >= tries) throw e;
        await new Promise((r) => setTimeout(r, 300 * n));
      }
    }
  }

  open() {
    return this.post<Opening>('open', {}, 10_000, 3);
  }

  /** The turn's id makes a second try safe: the same words are only answered once. */
  heard(text: string, turn: string) {
    return this.post<Say>('heard', { text, turn }, 45_000, 1);
  }

  async end(end: End) {
    await this.post('end', { end }, 10_000, 3).catch((e: Error) => console.error(`Call end not saved: ${e.message}`));
  }
}
