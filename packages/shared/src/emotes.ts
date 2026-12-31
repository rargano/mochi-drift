/** Quick messages between the two players of an online room. Only the id travels, never free text. */
export const EMOTES = [
  { id: 'hello', face: '👋', text: 'สวัสดี' },
  { id: 'thanks', face: '🙏', text: 'ขอบคุณ' },
  { id: 'where', face: '👀', text: 'ไปไหนละ' },
  { id: 'come', face: '🏁', text: 'มาๆ' },
  { id: 'win', face: '😎', text: 'เราชนะแน่' },
  { id: 'never', face: '😤', text: 'ไม่ยอมหรอก' },
] as const;
export type EmoteId = (typeof EMOTES)[number]['id'];

export function isValidEmoteId(id: unknown): id is EmoteId {
  return EMOTES.some(emote => emote.id === id);
}
