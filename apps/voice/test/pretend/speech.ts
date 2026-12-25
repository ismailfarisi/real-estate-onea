/** Stand-ins for the paid speech services: they carry real sound through LiveKit, but don't understand it. */
import { stt, tts } from '@livekit/agents';
import { AudioFrame } from '@livekit/rtc-node';

/** "Hears" the next line of a script each time somebody stops talking. */
export class PretendEars extends stt.STT {
  label = 'pretend.STT';
  private n = 0;
  constructor(private readonly script: string[]) { super({ streaming: false, interimResults: false }); }
  protected async _recognize(): Promise<stt.SpeechEvent> {
    const text = this.script[this.n++] ?? '';
    return { type: stt.SpeechEventType.FINAL_TRANSCRIPT, alternatives: [{ text, language: 'en' as never, startTime: 0, endTime: 0, confidence: 1 }] };
  }
  stream(): stt.SpeechStream { throw new Error('not streaming'); }
}

/** "Says" a line as a hum, 20 ms a character. */
export class PretendMouth extends tts.TTS {
  label = 'pretend.TTS';
  constructor() { super(24_000, 1, { streaming: false }); }
  synthesize(text: string) { return new Hum(text, this); }
  stream(): tts.SynthesizeStream { throw new Error('not streaming'); }
}
class Hum extends tts.ChunkedStream {
  label = 'pretend.Hum';
  protected async run() {
    const chunks = Math.min(150, this.inputText.length);
    for (let c = 0; c < chunks; c++) {
      const pcm = Int16Array.from({ length: 480 }, (_, i) => 8000 * Math.sin(((c * 480 + i) * 2 * Math.PI * 220) / 24_000));
      this.queue.put({ requestId: 'r', segmentId: 's', frame: new AudioFrame(pcm, 24_000, 1, 480), final: c === chunks - 1 });
    }
    this.queue.close();
  }
}
