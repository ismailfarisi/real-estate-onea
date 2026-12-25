/** A caller for the tests: joins the room like the website does, types or speaks, and writes down what it hears. */
import { AudioFrame, AudioSource, AudioStream, LocalAudioTrack, Room, RoomEvent, TrackPublishOptions, TrackSource } from '@livekit/rtc-node';
import { readFileSync } from 'node:fs';

export async function join(url: string, token: string) {
  const room = new Room();
  const said: string[] = [];
  let sound = 0;
  let closed = false;
  room.registerTextStreamHandler('lk.transcription', async (reader, who) => {
    const text = await reader.readAll();
    if (!who.identity.startsWith('visitor')) said.push(text);
  });
  room.on(RoomEvent.TrackSubscribed, async (track) => {
    for await (const f of new AudioStream(track as never) as unknown as AsyncIterable<AudioFrame>) if (f.data.some((v) => Math.abs(v) > 1000)) sound += (f.samplesPerChannel / f.sampleRate) * 1000;
  });
  room.on(RoomEvent.Disconnected, () => (closed = true));
  await room.connect(url, token, { autoSubscribe: true, dynacast: false });
  const until = async (what: string, ok: () => boolean, ms = 12_000) => {
    const end = Date.now() + ms;
    while (!ok()) {
      if (Date.now() > end) throw new Error(`Waited ${ms} ms for ${what}. Heard: ${JSON.stringify(said)}`);
      await new Promise((r) => setTimeout(r, 40));
    }
  };
  return {
    room, said, until, sound: () => sound, closed: () => closed,
    type: (text: string) => room.localParticipant!.sendText(text, { topic: 'lk.chat' }),
    hears: async (re: RegExp, ms?: number) => { await until(String(re), () => said.some((s) => re.test(s)), ms); return said.find((s) => re.test(s))!; },
    /** Plays a 16 kHz mono wav into the room, then silence, in real time. */
    speak: async (wav: string) => {
      const pcm = new Int16Array(readFileSync(wav).subarray(44).slice().buffer);
      const all = new Int16Array(pcm.length + 16_000 * 2);
      all.set(pcm);
      const source = new AudioSource(16_000, 1);
      const track = LocalAudioTrack.createAudioTrack('mic', source);
      await room.localParticipant!.publishTrack(track, new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }));
      for (let i = 0; i + 160 <= all.length; i += 160) await source.captureFrame(new AudioFrame(all.slice(i, i + 160), 16_000, 1, 160));
    },
    leave: () => room.disconnect(),
  };
}
