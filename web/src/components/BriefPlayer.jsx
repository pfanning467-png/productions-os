import { useEffect, useMemo, useRef, useState } from 'react';
import { BRIEF_SCRIPT, simulatedAlignment, wordsFromCharAlignment } from '../lib/brief.js';
import { Icon } from './ui.jsx';
import { rng, ts } from '../lib/format.js';

const BARS = 96;
const base = import.meta.env.BASE_URL;

export default function BriefPlayer() {
  const [words, setWords] = useState(() => simulatedAlignment());
  const [hasAudio, setHasAudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [open, setOpen] = useState(false);
  const audio = useRef(null);
  const raf = useRef(0);
  const t0 = useRef(0);

  // Use the real ElevenLabs render if it has been generated (ops/brief/generate_brief.py).
  useEffect(() => {
    // The single-file build (scripts/singlefile.mjs) embeds both files in window.__BRIEF.
    const embedded = typeof window !== 'undefined' && window.__BRIEF;
    (embedded ? Promise.resolve(embedded.alignment) : fetch(`${base}brief/alignment.json`).then((r) => (r.ok ? r.json() : Promise.reject())))
      .then((al) => {
        const a = new Audio(embedded ? embedded.audio : `${base}brief/morning-brief.mp3`);
        a.preload = 'auto';
        a.onended = () => { setPlaying(false); setT(0); };
        audio.current = a;
        setWords(wordsFromCharAlignment(al));
        setHasAudio(true);
      })
      .catch(() => {});
  }, []);

  const duration = words.length ? words[words.length - 1].end + 0.4 : 45;
  const amps = useMemo(() => {
    const r = rng('morning-brief');
    return Array.from({ length: BARS }, (_, i) => {
      const at = (i / BARS) * duration;
      const speaking = words.some((w) => at >= w.start - 0.05 && at <= w.end + 0.05);
      return speaking ? 0.35 + r() * 0.65 : 0.08 + r() * 0.1;
    });
  }, [words, duration]);

  useEffect(() => {
    if (!playing) return;
    const tick = () => {
      const now = audio.current && hasAudio ? audio.current.currentTime : (performance.now() - t0.current) / 1000;
      if (!hasAudio && now >= duration) { setPlaying(false); setT(0); return; }
      setT(now);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing, hasAudio, duration]);

  const toggle = () => {
    if (playing) {
      audio.current?.pause();
      setPlaying(false);
      return;
    }
    if (hasAudio) audio.current.play();
    t0.current = performance.now() - t * 1000;
    setPlaying(true);
    setOpen(true);
  };

  const seek = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nt = ((e.clientX - rect.left) / rect.width) * duration;
    if (audio.current && hasAudio) audio.current.currentTime = nt;
    t0.current = performance.now() - nt * 1000;
    setT(nt);
  };

  const cur = words.findIndex((w) => t >= w.start && t <= w.end + 0.08);

  return (
    <section className="brief" aria-label="Morning Ops Brief">
      <button className={`orb ${playing ? 'playing' : ''}`} onClick={toggle} aria-label={playing ? 'Pause brief' : 'Play brief'}>
        <Icon name={playing ? 'pause' : 'play'} size={20} />
      </button>
      <div className="brief-main">
        <div className="brief-top">
          <span className="brief-title">{playing ? 'Playing' : 'Play'} Morning Ops Brief</span>
          <span className="faint num" style={{ fontSize: 12.5 }}>{ts(t)} / {ts(duration)}</span>
          <span className="pill neutral" title={hasAudio ? 'Rendered with ElevenLabs Text to Speech (voice: Daniel, model: Eleven v4). Transcript timing aligned to the audio.' : 'Audio not generated yet; simulated timing'}>
            {hasAudio ? 'AI voice · Daniel · v4' : 'Simulated voice timing'}
          </span>
          <div className="wave" onClick={seek} role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(t)}>
            {amps.map((a, i) => (
              <i key={i} className={(i / BARS) * duration <= t ? 'p' : ''} style={{ height: `${Math.max(8, a * 100)}%` }} />
            ))}
          </div>
        </div>
        <div className={`transcript ${open ? 'open' : ''}`} onClick={() => setOpen(true)}>
          {words.length ? words.map((w, i) => (
            <span key={i} className={i === cur ? 'now' : i < cur || (cur === -1 && t > w.end) ? 'said' : ''}>{w.word} </span>
          )) : BRIEF_SCRIPT}
        </div>
      </div>
    </section>
  );
}
