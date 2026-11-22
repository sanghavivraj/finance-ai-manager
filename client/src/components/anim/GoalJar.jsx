// A little jar that fills to the goal's progress, with a moving wave. Coins drop in when `rain` is true.
const W = 76, H = 96, TOP = 14, BOT = 90, L = 8, R = 68;
const wave = (y) => { let d = `M${-24} ${y}`; for (let x = -24; x <= W + 24; x += 4) d += ` L${x} ${y + Math.sin((x / 24) * Math.PI * 2) * 2.6}`; return `${d} L${W + 24} 220 L-24 220 Z`; };

export default function GoalJar({ icon = '🎯', progress = 0, rain = false, done = false }) {
  const f = Math.max(0, Math.min(1, progress / 100));
  const y = BOT - f * (BOT - TOP - 8);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className={`shrink-0 ${done ? 'gj-glow' : ''}`} role="img" aria-label={`${Math.round(progress)}% saved`}>
      <defs>
        <clipPath id="gj-clip"><rect x={L} y={TOP} width={R - L} height={BOT - TOP} rx="14" /></clipPath>
        <linearGradient id="gj-liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6ee7d3" /><stop offset="1" stopColor="#0f9f8f" /></linearGradient>
      </defs>
      <rect x="22" y="2" width="32" height="12" rx="4" fill="#7464db" />
      <rect x={L} y={TOP} width={R - L} height={BOT - TOP} rx="14" className="gj-glass" />
      <g clipPath="url(#gj-clip)">
        <g style={{ transform: `translateY(${y - BOT}px)`, transition: 'transform 1.2s cubic-bezier(.22,1,.36,1)' }}>
          <g className="gj-wave"><path d={wave(BOT)} fill="url(#gj-liq)" /></g>
        </g>
        {rain && [0, 1, 2, 3, 4].map((k) => (
          <circle key={k} cx={20 + k * 9} cy={TOP} r="4.5" fill="#fde68a" stroke="#f59e0b" strokeWidth="1.5" className="gj-coin" style={{ animationDelay: `${k * 0.22}s` }} />
        ))}
      </g>
      <rect x={L} y={TOP} width={R - L} height={BOT - TOP} rx="14" fill="none" className="gj-edge" strokeWidth="3" />
      <text x={W / 2} y={f > 0.55 ? 40 : 62} textAnchor="middle" fontSize="26" style={{ transition: 'all .6s' }}>{icon}</text>
      {done && [0, 1, 2].map((k) => <text key={k} x={12 + k * 26} y={10 + (k % 2) * 6} fontSize="11" className="gj-spark" style={{ animationDelay: `${k * 0.4}s` }}>✨</text>)}
    </svg>
  );
}
