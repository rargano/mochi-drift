import { voiceMessage, type VoiceChat, type VoiceView } from './voice-chat';

/** The two voice buttons: a row in the lobby, and small round buttons during a race. */
export function createVoiceBar(root: HTMLElement, voice: VoiceChat) {
  const mic = root.querySelector<HTMLButtonElement>('#voice-mic')!, peer = root.querySelector<HTMLButtonElement>('#voice-peer')!;
  const text = root.querySelector<HTMLElement>('#voice-text')!, lobbySlot = root.parentElement!;
  // A focused button would swallow the space bar, which is the drift key.
  mic.addEventListener('click', () => { mic.blur(); void voice.toggleMic(); });
  peer.addEventListener('click', () => { peer.blur(); voice.togglePeer(); });
  return {
    render(view: VoiceView) {
      const label = (button: HTMLButtonElement, name: string) => { button.querySelector('span')!.textContent = name; button.setAttribute('aria-label', name); };
      label(mic, view.mic ? 'ปิดไมค์' : 'เปิดไมค์');
      label(peer, view.peerMuted ? 'เปิดเสียงเพื่อน' : 'ปิดเสียงเพื่อน');
      mic.setAttribute('aria-pressed', String(view.mic));
      peer.setAttribute('aria-pressed', String(view.peerMuted));
      mic.classList.toggle('is-off', !view.mic);
      mic.classList.toggle('is-speaking', view.speaking);
      mic.classList.toggle('is-invited', view.status === 'off' && view.peerJoined);
      peer.classList.toggle('is-off', view.peerMuted);
      peer.classList.toggle('is-speaking', view.peerSpeaking);
      peer.hidden = view.status !== 'connected';
      text.textContent = voiceMessage(view);
      text.hidden = !text.textContent;
    },
    place(visible: boolean, racing: boolean) {
      root.hidden = !visible;
      const home = racing ? document.getElementById('app')! : lobbySlot;
      if (root.parentElement !== home) home.append(root);
      root.classList.toggle('in-race', racing);
    },
  };
}
