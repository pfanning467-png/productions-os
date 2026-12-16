import { useEffect, useState, useCallback } from 'react';

export const LANE = {
  auto_deliver: { label: 'Auto-deliver', tone: 'good', icon: 'check' },
  human_review: { label: 'Human review', tone: 'warning', icon: 'eye' },
  redispatch: { label: 'Re-dispatch', tone: 'critical', icon: 'redo' },
  approved: { label: 'Approved by human', tone: 'good', icon: 'check' },
  redispatched: { label: 'Re-dispatched', tone: 'info', icon: 'redo' },
};

export function Icon({ name, size = 14 }) {
  const p = { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' };
  switch (name) {
    case 'check': return <svg {...p}><path d="M3.5 8.5l3 3 6-7" /></svg>;
    case 'eye': return <svg {...p}><path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="1.8" /></svg>;
    case 'redo': return <svg {...p}><path d="M12.5 3v3.5H9" /><path d="M12.3 6.3A5 5 0 1 0 13 9" /></svg>;
    case 'alert': return <svg {...p}><path d="M8 2l6.5 11.5h-13z" /><path d="M8 6.5v3M8 11.6v.1" /></svg>;
    case 'play': return <svg width={size} height={size} viewBox="0 0 16 16"><path d="M4.5 2.8v10.4L13 8z" fill="currentColor" /></svg>;
    case 'pause': return <svg width={size} height={size} viewBox="0 0 16 16"><rect x="3.5" y="2.8" width="3" height="10.4" rx="1" fill="currentColor" /><rect x="9.5" y="2.8" width="3" height="10.4" rx="1" fill="currentColor" /></svg>;
    case 'arrow': return <svg {...p}><path d="M3 8h10M9 4l4 4-4 4" /></svg>;
    case 'up': return <svg {...p}><path d="M8 13V3M4 7l4-4 4 4" /></svg>;
    case 'down': return <svg {...p}><path d="M8 3v10M4 9l4 4 4-4" /></svg>;
    case 'code': return <svg {...p}><path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5" /></svg>;
    case 'bolt': return <svg {...p}><path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8z" /></svg>;
    case 'book': return <svg {...p}><path d="M2.5 3h4A1.5 1.5 0 0 1 8 4.5V13a1.5 1.5 0 0 0-1.5-1.5h-4zM13.5 3h-4A1.5 1.5 0 0 0 8 4.5V13a1.5 1.5 0 0 1 1.5-1.5h4z" /></svg>;
    case 'doc': return <svg {...p}><path d="M4 1.5h5.5L12.5 4.5V14.5H4z" /><path d="M9 1.5V5h3.5M6 8h4.5M6 10.5h4.5" /></svg>;
    case 'clock': return <svg {...p}><circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.5 1.5" /></svg>;
    case 'users': return <svg {...p}><circle cx="6" cy="5.5" r="2.5" /><path d="M1.5 13.5c.6-2.5 2.3-3.8 4.5-3.8s3.9 1.3 4.5 3.8M11 3.2a2.3 2.3 0 0 1 0 4.5M12.4 9.9c1.1.5 1.8 1.6 2.1 3.6" /></svg>;
    case 'euro': return <svg {...p}><path d="M12 3.5A5 5 0 1 0 12 12.5M2.5 6.8h6.5M2.5 9.2h6.5" /></svg>;
    case 'radar': return <svg {...p}><circle cx="8" cy="8" r="6" /><circle cx="8" cy="8" r="3" /><path d="M8 8l4-4" /></svg>;
    default: return null;
  }
}

export function Pill({ tone = 'neutral', icon, children, title }) {
  return <span className={`pill ${tone}`} title={title}>{icon && <Icon name={icon} size={12} />}{children}</span>;
}

export function LanePill({ lane }) {
  const l = LANE[lane];
  if (!l) return <Pill>In production</Pill>;
  return <Pill tone={l.tone} icon={l.icon}>{l.label}</Pill>;
}

export function StatusPill({ status }) {
  if (status === 'deficit') return <Pill tone="critical" icon="alert">Deficit</Pill>;
  if (status === 'watch') return <Pill tone="warning" icon="eye">Watch</Pill>;
  return <Pill tone="good" icon="check">Healthy</Pill>;
}

export function scoreTone(score, auto, review) {
  if (score >= auto) return 'var(--good)';
  if (score >= review) return 'var(--warning)';
  return 'var(--critical)';
}

export function ScoreBar({ score, auto, review }) {
  const w = Math.max(0, Math.min(1, (score - 70) / 30));
  return (
    <span className="scorebar">
      <span className="track"><span className="fill" style={{ width: `${w * 100}%`, background: scoreTone(score, auto, review) }} /></span>
      <b className="num">{score.toFixed(1)}</b>
    </span>
  );
}

export function Tile({ label, value, delta, dir, icon }) {
  return (
    <div className="tile">
      <div className="l">{icon && <Icon name={icon} />}{label}</div>
      <div className="v num">{value}</div>
      {delta && <div className={`d ${dir || ''}`}>{delta}</div>}
    </div>
  );
}

export function Modal({ onClose, title, sub, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" style={wide ? { width: 'min(1180px,100%)' } : undefined}>
        <div className="modal-h">
          <div>{title}{sub && <div className="muted" style={{ fontSize: 13, marginTop: 3 }}>{sub}</div>}</div>
          <button className="x" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}

// Lightweight hover tooltip shared by charts
export function useTip() {
  const [tip, setTip] = useState(null);
  const show = useCallback((e, content) => setTip({ x: e.clientX, y: e.clientY, content }), []);
  const hide = useCallback(() => setTip(null), []);
  const node = tip ? (
    <div className="tip" style={{ left: Math.min(tip.x + 14, window.innerWidth - 290), top: tip.y + 14 }}>{tip.content}</div>
  ) : null;
  return { show, hide, node };
}

export function TipBody({ title, rows }) {
  return (
    <>
      <div className="tt">{title}</div>
      {rows.map(([k, v]) => <div className="tr" key={k}><span>{k}</span><b>{v}</b></div>)}
    </>
  );
}

export function Slider({ label, value, min, max, step, onChange, fmt }) {
  return (
    <label className="ctrl">
      <span className="ctrl-h"><span>{label}</span><b>{fmt ? fmt(value) : value}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
