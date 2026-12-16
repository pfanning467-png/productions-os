// The Morning Ops Brief. Single source of truth: ops/brief/script.txt (also what the
// ElevenLabs render reads). scripts/check-brief.mjs checks every claim against the data.
import script from '../../../ops/brief/script.txt?raw';

export const BRIEF_SCRIPT = script.trim();

// Fallback timing when no generated audio is present: ~2.6 words/s with pauses on punctuation.
export function simulatedAlignment(text = BRIEF_SCRIPT) {
  const words = text.split(/\s+/);
  let t = 0.3;
  return words.map((w) => {
    const dur = 0.16 + w.replace(/[^\w]/g, '').length * 0.035;
    const item = { word: w, start: t, end: t + dur };
    t += dur + (/[.:]$/.test(w) ? 0.42 : /,$/.test(w) ? 0.2 : 0.05);
    return item;
  });
}

// Convert ElevenLabs character-level alignment (from /v1/text-to-speech/{id}/with-timestamps)
// into word timings for transcript highlighting.
export function wordsFromCharAlignment(al) {
  const chars = al.characters;
  const st = al.character_start_times_seconds;
  const en = al.character_end_times_seconds;
  const out = [];
  let cur = null;
  for (let i = 0; i < chars.length; i++) {
    if (/\s/.test(chars[i])) { if (cur) { out.push(cur); cur = null; } continue; }
    if (!cur) cur = { word: '', start: st[i], end: en[i] };
    cur.word += chars[i];
    cur.end = en[i];
  }
  if (cur) out.push(cur);
  return out;
}
