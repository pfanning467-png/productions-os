export const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
export const eur = (x, d = 0) =>
  `€${Number(x).toLocaleString('en-IE', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
export const eurK = (x) => (Math.abs(x) >= 1000 ? `€${(x / 1000).toFixed(1)}k` : eur(x));
export const int = (x) => Number(x).toLocaleString('en-IE');
export const ts = (s) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
};
export const hm = (min) => {
  if (min <= 0) return 'breached';
  const h = Math.floor(min / 60);
  const m = Math.floor(min % 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
};
export const clock = (d) => d.toLocaleTimeString('en-IE', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Dublin' });

// Seeded PRNG so waveforms are stable per project
export function rng(seedStr) {
  let h = 2166136261;
  for (const c of seedStr) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DAYS = (() => {
  // Sandbox snapshot is a Wednesday; label the 7-day horizon accordingly.
  return ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue'];
})();
