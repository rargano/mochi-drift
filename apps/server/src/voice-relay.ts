import type { IceServer, VoiceSignal } from '@mochi-drift/shared';

const MAX_SDP = 20_000, MAX_CANDIDATE = 1_000;
const WINDOW_MS = 10_000, MAX_PER_WINDOW = 150;

/** Rebuilds a signal from known fields only, or rejects it. Voice itself never passes through the server. */
export function cleanVoiceSignal(data: unknown): VoiceSignal | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const { kind, reply, mic, call, sdp, candidate, sdpMid, sdpMLineIndex } = data as Record<string, unknown>;
  if (kind === 'hello') return typeof reply === 'boolean' && typeof mic === 'boolean' ? { kind, reply, mic } : undefined;
  if (kind === 'mic') return typeof mic === 'boolean' ? { kind, mic } : undefined;
  if (typeof call !== 'string' || !/^[\w-]{1,64}$/.test(call)) return undefined;
  if (kind === 'offer' || kind === 'answer') return typeof sdp === 'string' && sdp.length > 0 && sdp.length <= MAX_SDP ? { kind, call, sdp } : undefined;
  if (kind === 'ice') {
    if (typeof candidate !== 'string' || candidate.length > MAX_CANDIDATE) return undefined;
    if (sdpMid !== null && (typeof sdpMid !== 'string' || sdpMid.length > 32)) return undefined;
    if (sdpMLineIndex !== null && !(Number.isInteger(sdpMLineIndex) && (sdpMLineIndex as number) >= 0 && (sdpMLineIndex as number) < 16)) return undefined;
    return { kind, call, candidate, sdpMid: sdpMid as string | null, sdpMLineIndex: sdpMLineIndex as number | null };
  }
  return undefined;
}

export function createVoiceLimiter(now = Date.now) {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    allow(playerId: string) {
      const time = now(), window = windows.get(playerId);
      if (!window || time - window.start >= WINDOW_MS) { windows.set(playerId, { start: time, count: 1 }); return true; }
      return ++window.count <= MAX_PER_WINDOW;
    },
    forget(playerId: string) { windows.delete(playerId); },
  };
}

/** STUN finds a direct route; the optional TURN relay covers networks that block one.
 *  Providers show the relay as a bare host:port, and one address without its scheme stops the browser from connecting at all. */
export function voiceIceServers(env: Record<string, string | undefined> = process.env): IceServer[] {
  const list = (value: string | undefined) => (value ?? '').split(',').map(url => url.trim()).filter(Boolean);
  const stun = list(env.STUN_URLS ?? 'stun:stun.l.google.com:19302'), turn = list(env.TURN_URLS).map(url => /^turns?:/i.test(url) ? url : `turn:${url}`);
  const servers: IceServer[] = [];
  if (stun.length) servers.push({ urls: stun });
  if (turn.length && env.TURN_USERNAME && env.TURN_PASSWORD) servers.push({ urls: turn, username: env.TURN_USERNAME, credential: env.TURN_PASSWORD });
  return servers;
}
