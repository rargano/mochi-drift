import type { IceServer, VoiceSignal } from '@mochi-drift/shared';

/** Voice between the two players of an online room. Sound goes browser to browser; the game server only introduces them. */
export type VoiceStatus = 'off' | 'waiting' | 'connecting' | 'connected' | 'failed';
export interface VoiceView {
  status: VoiceStatus;
  mic: boolean;
  peerJoined: boolean;
  peerMic: boolean;
  peerMuted: boolean;
  speaking: boolean;
  peerSpeaking: boolean;
  /** The browser is showing its permission question. */
  asking: boolean;
  /** Why the microphone could not be opened; the player can still listen. */
  micProblem: '' | 'denied' | 'missing' | 'insecure';
}

const MAX_RETRIES = 2, SPEAK_LEVEL = .018, SPEAK_HOLD_MS = 450;

export function createVoiceChat(hooks: {
  send(signal: VoiceSignal): void;
  iceServers(): Promise<IceServer[]>;
  changed(view: VoiceView): void;
}) {
  const fresh = (): VoiceView => ({ status: 'off', mic: false, peerJoined: false, peerMic: false, peerMuted: false, speaking: false, peerSpeaking: false, asking: false, micProblem: '' });
  let view = fresh();
  let peerId: string | undefined, offers = false;
  let pc: RTCPeerConnection | undefined, call = '', sender: RTCRtpSender | undefined;
  let track: MediaStreamTrack | undefined, retries = 0, opening = false;
  // Bumped whenever voice stops, so a slow permission prompt or reply cannot bring it back.
  let session = 0;
  let queue: Promise<void> = Promise.resolve();
  let context: AudioContext | undefined, meterTimer: ReturnType<typeof setInterval> | undefined;
  const meters = new Map<'speaking' | 'peerSpeaking', { source: MediaStreamAudioSourceNode; analyser: AnalyserNode; heardAt: number }>();
  let speaker: HTMLAudioElement | undefined;

  function set(change: Partial<VoiceView>) {
    if (Object.entries(change).every(([key, value]) => view[key as keyof VoiceView] === value)) return;
    view = { ...view, ...change };
    hooks.changed(view);
  }

  function measure(name: 'speaking' | 'peerSpeaking', source?: MediaStreamTrack) {
    meters.get(name)?.source.disconnect();
    meters.delete(name);
    set({ [name]: false });
    if (source && context) {
      const node = context.createMediaStreamSource(new MediaStream([source])), analyser = context.createAnalyser();
      analyser.fftSize = 512;
      node.connect(analyser);
      meters.set(name, { source: node, analyser, heardAt: -Infinity });
    }
    if (!meters.size) { clearInterval(meterTimer); meterTimer = undefined; }
    else meterTimer ??= setInterval(() => {
      for (const [key, meter] of meters) {
        const samples = new Float32Array(meter.analyser.fftSize);
        meter.analyser.getFloatTimeDomainData(samples);
        if (Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) > SPEAK_LEVEL) meter.heardAt = performance.now();
        set({ [key]: performance.now() - meter.heardAt < SPEAK_HOLD_MS && !(key === 'peerSpeaking' && view.peerMuted) });
      }
    }, 100);
  }

  function hangUp() {
    if (pc) { pc.onicecandidate = pc.ontrack = pc.onconnectionstatechange = null; pc.close(); }
    pc = sender = undefined;
    call = '';
    measure('peerSpeaking');
    if (speaker) speaker.srcObject = null;
  }

  async function dial(name: string) {
    hangUp();
    const mine = session, servers = await hooks.iceServers().catch(() => []);
    if (mine !== session) return undefined;
    const connection = new RTCPeerConnection({ iceServers: servers });
    pc = connection;
    call = name;
    set({ status: 'connecting' });
    connection.onicecandidate = ({ candidate }) => {
      if (candidate?.candidate) hooks.send({ kind: 'ice', call: name, candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex });
    };
    connection.ontrack = event => {
      speaker ??= new Audio();
      speaker.autoplay = true;
      speaker.muted = view.peerMuted;
      speaker.srcObject = new MediaStream([event.track]);
      void speaker.play().catch(() => { /* Starts by itself once the browser allows sound. */ });
      measure('peerSpeaking', event.track);
    };
    connection.onconnectionstatechange = () => {
      if (pc !== connection) return;
      if (connection.connectionState === 'connected') { retries = 0; set({ status: 'connected' }); }
      if (connection.connectionState !== 'failed') return;
      hangUp();
      set({ status: 'failed' });
      // One side redials. The other only says it is still here, in case the first has just reloaded the page.
      if (offers && retries++ < MAX_RETRIES) hello(true);
      else hooks.send({ kind: 'mic', mic: view.mic });
    };
    return connection;
  }

  const hello = (reply: boolean) => hooks.send({ kind: 'hello', reply, mic: view.mic });

  async function offer() {
    const name = crypto.randomUUID(), connection = await dial(name);
    if (!connection) return;
    sender = connection.addTransceiver(track ?? 'audio', { direction: 'sendrecv' }).sender;
    const description = await connection.createOffer();
    await connection.setLocalDescription(description);
    if (pc === connection) hooks.send({ kind: 'offer', call: name, sdp: description.sdp! });
  }

  async function handle(signal: VoiceSignal) {
    if (signal.kind === 'hello' || signal.kind === 'mic') set({ peerJoined: true, peerMic: signal.mic });
    if (view.status === 'off') return; // Nothing leaves this browser until its own player joins.
    if (signal.kind === 'hello') {
      if (signal.reply) { hangUp(); set({ status: 'connecting' }); hello(false); }
      if (offers && !pc) await offer();
    } else if (signal.kind === 'offer') {
      const connection = await dial(signal.call);
      if (!connection) return;
      await connection.setRemoteDescription({ type: 'offer', sdp: signal.sdp });
      const transceiver = connection.getTransceivers()[0];
      transceiver.direction = 'sendrecv';
      sender = transceiver.sender;
      await sender.replaceTrack(track ?? null);
      const description = await connection.createAnswer();
      await connection.setLocalDescription(description);
      if (pc === connection) hooks.send({ kind: 'answer', call: signal.call, sdp: description.sdp! });
    } else if (signal.kind === 'answer') {
      if (pc && signal.call === call) await pc.setRemoteDescription({ type: 'answer', sdp: signal.sdp });
    } else if (signal.kind === 'ice') {
      if (pc && signal.call === call) await pc.addIceCandidate({ candidate: signal.candidate, sdpMid: signal.sdpMid, sdpMLineIndex: signal.sdpMLineIndex });
    }
  }

  function closeMic() {
    if (track) { track.onended = null; track.stop(); }
    track = undefined;
    measure('speaking');
    void sender?.replaceTrack(null).catch(() => {});
    set({ mic: false });
  }

  async function openMic() {
    if (!navigator.mediaDevices?.getUserMedia) { set({ micProblem: 'insecure' }); return; }
    const mine = session;
    set({ asking: true, micProblem: '' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const opened = stream.getAudioTracks()[0];
      if (mine !== session) { opened.stop(); return; }
      track = opened;
      track.onended = () => { closeMic(); hooks.send({ kind: 'mic', mic: false }); };
      set({ mic: true, micProblem: '' });
      measure('speaking', track);
      await sender?.replaceTrack(track);
    } catch (error) {
      if (mine === session) set({ micProblem: (error as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'missing' });
    } finally { if (mine === session) set({ asking: false }); }
  }

  function stop() {
    session++;
    closeMic();
    hangUp();
    void context?.close().catch(() => {});
    context = undefined;
    retries = 0;
    opening = false;
    queue = Promise.resolve();
    set(fresh());
  }

  return {
    view: () => view,
    /** The other player in the room, or nobody. A different person never inherits an open microphone. */
    setPeer(selfId: string | undefined, id: string | undefined) {
      // The room can be announced just before this player learns their own id.
      const next = selfId ? id : undefined;
      if (next === peerId) return;
      stop();
      peerId = next;
      offers = !!selfId && !!next && selfId < next;
    },
    /** The first press joins the conversation; later presses open and close the microphone. */
    async toggleMic() {
      if (!peerId || opening) return;
      opening = true;
      const mine = session, joining = view.status === 'off';
      try {
        context ??= new AudioContext();
        void context.resume().catch(() => {});
        if (view.mic) closeMic(); else await openMic();
        if (mine !== session) return;
        // Without a connection a new press tries again.
        if (joining || view.status === 'failed') { retries = 0; set({ status: 'waiting' }); hello(true); }
        else hooks.send({ kind: 'mic', mic: view.mic });
      } finally { if (mine === session) opening = false; }
    },
    togglePeer() {
      set({ peerMuted: !view.peerMuted });
      if (speaker) speaker.muted = view.peerMuted;
    },
    receive(signal: VoiceSignal) {
      const mine = session;
      queue = queue.then(() => mine === session ? handle(signal) : undefined).catch(() => { /* A stale or damaged signal must not stop later ones. */ });
      return queue;
    },
    /** After the game connection returns, redial only if the voice link did not survive by itself. */
    resync() { if (view.status !== 'off' && pc?.connectionState !== 'connected') { retries = 0; hello(true); } },
    stop() { stop(); peerId = undefined; },
  };
}
export type VoiceChat = ReturnType<typeof createVoiceChat>;

/** One short line for the player, or nothing when the icons say it all. */
export function voiceMessage(view: VoiceView): string {
  if (view.asking) return 'กดอนุญาตให้ใช้ไมค์ในเบราว์เซอร์';
  if (view.micProblem === 'insecure') return 'ใช้ไมค์ได้เฉพาะเว็บที่เป็น HTTPS';
  if (view.status === 'failed') return 'เครือข่ายนี้ต่อเสียงตรงถึงกันไม่ได้ แข่งต่อได้ตามปกติ';
  if (view.micProblem === 'denied') return 'เบราว์เซอร์ไม่อนุญาตให้ใช้ไมค์ แต่ยังฟังเพื่อนได้';
  if (view.micProblem === 'missing') return 'เปิดไมค์ไม่ได้ แต่ยังฟังเพื่อนได้';
  if (view.status === 'off') return view.peerJoined ? 'เพื่อนเปิดไมค์รออยู่ กดเพื่อคุยด้วย' : 'กดเปิดไมค์เพื่อคุยกับเพื่อน';
  if (view.status === 'waiting') return 'รอเพื่อนกดเปิดไมค์';
  if (view.status === 'connecting') return 'กำลังต่อเสียง…';
  return view.peerMic ? '' : 'เพื่อนปิดไมค์อยู่';
}
