import { AccessToken, AgentDispatchClient, EgressClient, EncodedFileOutput, EncodedFileType, RoomAgentDispatch, RoomConfiguration, RoomServiceClient, S3Upload, SipClient, TrackSource } from 'livekit-server-sdk';
import { config } from '../../config.js';

/** The name the voice agent (apps/voice) registers under. */
export const VOICE_AGENT = 'property-voice';

/** What the calls need from LiveKit, swappable in tests. */
export interface Line {
  /** A key for the visitor's browser: one room, their microphone only, for a few minutes. */
  webToken(o: { room: string; callId: string; seconds: number }): Promise<string>;
  /** Phones someone, with the recording and the agent already in the room. Returns the recording's id. */
  dial(o: { room: string; callId: string; to: string; from: string; seconds: number }): Promise<string>;
  hangUp(room: string): Promise<void>;
}

const http = (url: string) => url.replace(/^ws/, 'http');

/**
 * The phone part has not been run against a real phone line. It stays off until a line, a recording
 * store and the telemarketing approval are all in place (see callBlocks).
 */
export class LiveKitLine implements Line {
  private get v() {
    const v = config.voice;
    if (!v) throw new Error('LiveKit isn\'t set up');
    return v;
  }

  async webToken({ room, callId, seconds }: { room: string; callId: string; seconds: number }) {
    const t = new AccessToken(this.v.apiKey, this.v.apiSecret, { identity: `visitor-${callId.slice(0, 8)}`, ttl: seconds + 60 });
    t.addGrant({ room, roomJoin: true, canPublish: true, canPublishSources: [TrackSource.MICROPHONE], canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: false });
    t.roomConfig = new RoomConfiguration({ name: room, emptyTimeout: 30, departureTimeout: 10, maxParticipants: 2, agents: [new RoomAgentDispatch({ agentName: VOICE_AGENT, metadata: JSON.stringify({ callId }) })] });
    return t.toJwt();
  }

  async dial(o: { room: string; callId: string; to: string; from: string; seconds: number }) {
    const { url, apiKey, apiSecret, sipTrunk, recordingBucket } = this.v;
    const s3 = config.s3Recording;
    if (!sipTrunk || !recordingBucket || !s3) throw new Error('No phone line or recording store is set up');
    await new RoomServiceClient(http(url), apiKey, apiSecret).createRoom({ name: o.room, emptyTimeout: 30, departureTimeout: 10, maxParticipants: 3 });
    // The recording starts first, so there is no call without one.
    const rec = await new EgressClient(http(url), apiKey, apiSecret).startRoomCompositeEgress(o.room, new EncodedFileOutput({ fileType: EncodedFileType.OGG, filepath: `calls/${o.callId}.ogg`, output: { case: 's3', value: new S3Upload({ ...s3, bucket: recordingBucket }) } }), { audioOnly: true });
    await new AgentDispatchClient(http(url), apiKey, apiSecret).createDispatch(o.room, VOICE_AGENT, { metadata: JSON.stringify({ callId: o.callId }) });
    await new SipClient(http(url), apiKey, apiSecret).createSipParticipant(sipTrunk, o.to, o.room, { fromNumber: o.from, participantIdentity: `phone-${o.callId.slice(0, 8)}`, ringingTimeout: 30, maxCallDuration: o.seconds });
    return rec.egressId;
  }

  async hangUp(room: string) {
    const { url, apiKey, apiSecret } = this.v;
    await new RoomServiceClient(http(url), apiKey, apiSecret).deleteRoom(room).catch(() => undefined);
  }
}
