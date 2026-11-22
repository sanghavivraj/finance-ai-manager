import { X } from 'lucide-react';
import { formatINR } from '../../utils/currency.js';

// The top of both dialogs: a petrol-pump display. The amount is typed straight into the LCD, and pump-style
// preset buttons add to it. Always dark (like the real pump), in both themes.
const TONES = { expense: '#fbbf24', income: '#5eead4', budget: '#c4b5fd', goal: '#86efac' };

export default function Lcd({ id, title, label, tone = 'expense', value, onChange, presets, onClose, status = 'READY', children }) {
  const color = TONES[tone] || TONES.expense;
  const add = (n) => onChange(String(Math.round(((parseFloat(value) || 0) + n) * 100) / 100));
  return (
    <div className="relative px-5 pt-4 pb-5 text-white" style={{ background: 'linear-gradient(135deg,#2e1065 0%,#4c1d95 55%,#3b0764 100%)' }}>
      <div className="flex items-center justify-between">
        <h2 id={id} className="text-[11px] font-extrabold tracking-[0.22em] text-violet-200">{title}</h2>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-violet-200">
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: color }} />{status}
          </span>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-full text-violet-200 hover:bg-white/10 hover:text-white transition">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="mt-3 rounded-2xl px-4 pt-2.5 pb-3 shadow-inner" style={{ background: '#0b1220' }}>
        <label htmlFor={`${id}-amount`} className="block text-[11px] font-mono tracking-[0.18em] truncate" style={{ color }}>{label}</label>
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-mono font-extrabold opacity-70" style={{ color }}>₹</span>
          <input
            id={`${id}-amount`} type="number" inputMode="decimal" min="0.01" step="any" placeholder="0" required autoFocus
            value={value} onChange={(e) => onChange(e.target.value)}
            className="w-full min-w-0 bg-transparent outline-none text-right text-4xl sm:text-5xl font-mono font-extrabold placeholder:opacity-30 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            style={{ color }}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
        {presets.map((n) => (
          <button key={n} type="button" onClick={() => add(n)}
            className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 active:scale-95 border border-white/15 transition">
            +{formatINR(n).replace(/\.00$/, '')}
          </button>
        ))}
        {children}
        {value !== '' && (
          <button type="button" onClick={() => onChange('')} className="px-3 py-1.5 rounded-xl text-xs font-bold text-violet-200 hover:text-white transition">Clear</button>
        )}
      </div>
    </div>
  );
}
