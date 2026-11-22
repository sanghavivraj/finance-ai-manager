import { useMemo, useRef, useState } from 'react';
import PaceStatus from './PaceStatus.jsx';
import ExpensePopover, { useExpenseBox, useMonthExpenses } from './ExpensePopover.jsx';
import { formatINR } from '../utils/currency.js';
import { categoryColor, statusColor } from '../utils/categories.js';
import { useTheme } from '../context/ThemeContext.jsx';

// "Pump" view of the monthly money flow: income = the pump's tank, every spending category = a hose that
// ends in a can, filled to the % of that category's budget. Click a hose / can to see its expenses.
const CAN_W = 96, CAN_H = 190, CAN_Y = 470;
const GC = { x: 165, y: 262, r: 66 };
const TRANSFERS = ['savings', 'investments'];

const ang = (f) => Math.PI + f * Math.PI;
const gp = (f, r) => [GC.x + r * Math.cos(ang(f)), GC.y + r * Math.sin(ang(f))];
const arc = (f0, f1, r) => { const a = gp(f0, r), b = gp(f1, r); return `M${a[0]} ${a[1]} A${r} ${r} 0 0 1 ${b[0]} ${b[1]}`; };
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

export default function PumpChart({ income = 0, left = 0, spentTotal = 0, spending = [], budgets = [], refreshKey, onMore }) {
  const { theme, isDark } = useTheme();
  const glass = isDark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.6)';
  const wrapRef = useRef(null);
  const [hover, setHover] = useState(null);
  const box = useExpenseBox(wrapRef);
  const expenses = useMonthExpenses(refreshKey);

  const now = new Date();
  const day = now.getDate();
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

  const cats = useMemo(() => {
    const budgetBy = new Map(budgets.map((b) => [b.category_id, parseFloat(b.amount || 0)]));
    return spending
      .filter((s) => !TRANSFERS.includes((s.category_name || '').toLowerCase()))
      .map((s) => ({ id: s.category_id, name: s.category_name, spent: parseFloat(s.spent || 0), budget: budgetBy.get(s.category_id) || 0 }))
      .filter((c) => c.spent > 0 || c.budget > 0)
      .sort((a, b) => b.budget - a.budget || b.spent - a.spent)
      .slice(0, 7);
  }, [spending, budgets]);

  const n = cats.length;
  const maxSpent = Math.max(1, ...cats.map((c) => c.spent));
  const spacing = Math.min(150, 700 / Math.max(n, 1));
  const firstX = 430 + (5 - Math.min(n, 5)) * 0; // cans start right of the pump
  const canX = (i) => firstX + i * spacing;
  const laneGap = Math.min(15, 80 / Math.max(n, 1));
  const laneY = (i) => 270 + (n - 1 - i) * laneGap;
  const hoseD = (i) => {
    const sx = 304, sy = laneY(i), ex = canX(i), ey = CAN_Y - CAN_H / 2 - 14, dx = ex - sx, dy = ey - sy;
    return `M${sx} ${sy} C${sx + dx * 0.93} ${sy} ${ex} ${sy + dy * 0.22} ${ex} ${ey}`;
  };

  const f = income > 0 ? clamp(left / income) : 0;
  const low = f < 0.25;
  const tank = { x: 100, y: 310, w: 130, h: 260 };
  const burn = day > 0 ? spentTotal / day : 0;
  const overNames = cats.filter((c) => c.budget > 0 && c.spent > c.budget).map((c) => c.name);

  const sel = box.open ? cats.findIndex((c) => c.id === box.open.key) : -1;
  const selCat = sel >= 0 ? cats[sel] : null;
  const focus = hover !== null ? hover : (sel >= 0 ? sel : null);
  const fc = focus !== null ? cats[focus] : null;
  const col = (name) => categoryColor(name, theme);
  const crit = statusColor('critical', theme);

  if (n === 0) {
    return <div className="text-center text-slate-500 py-12 text-sm">Add a budget or an expense to fill the pump.</div>;
  }

  const pctOf = (c) => (c.budget > 0 ? c.spent / c.budget : c.spent / maxSpent);

  return (
    <div>
      <div ref={wrapRef} className="relative">
        <svg viewBox="0 0 1200 640" className="w-full h-auto block" role="img" aria-label="Pump chart: income tank and spending cans by category">
          <defs>
            <linearGradient id="pc-body" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5b21b6" /><stop offset=".4" stopColor="#7c3aed" /><stop offset="1" stopColor="#3b0764" /></linearGradient>
            <linearGradient id="pc-liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6ee7d3" /><stop offset="1" stopColor="#0f9f8f" /></linearGradient>
            <linearGradient id="pc-liqlow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fda4af" /><stop offset="1" stopColor="#e11d48" /></linearGradient>
            <clipPath id="pc-tank"><rect x={tank.x} y={tank.y} width={tank.w} height={tank.h} rx="24" /></clipPath>
            <filter id="pc-sh" x="-20%" y="-10%" width="140%" height="130%"><feDropShadow dx="0" dy="8" stdDeviation="9" floodColor="#334155" floodOpacity=".22" /></filter>
            {cats.map((c, i) => (
              <clipPath key={c.id} id={`pc-can-${i}`}><rect x={-CAN_W / 2} y={-CAN_H / 2} width={CAN_W} height={CAN_H} rx="22" /></clipPath>
            ))}
          </defs>

          {/* hoses */}
          {cats.map((c, i) => {
            const dim = focus !== null && focus !== i, d = hoseD(i), isSel = sel === i;
            return (
              <g key={c.id} opacity={dim ? 0.2 : 1} style={{ transition: 'opacity .25s' }}>
                <path d={d} fill="none" stroke="#0b1220" strokeWidth={isSel ? 18 : 15} strokeLinecap="round" />
                <path d={d} fill="none" stroke={col(c.name)} strokeOpacity=".9" strokeWidth={isSel ? 14 : 11} strokeLinecap="round" />
                <path d={d} fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeDasharray="2 14" className="pc-flow" pointerEvents="none" />
                <path d={d} fill="none" stroke="transparent" strokeWidth="28" strokeLinecap="round" pointerEvents="stroke" style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={(e) => box.show(c.id, e)} />
              </g>
            );
          })}

          {/* pump */}
          <g filter="url(#pc-sh)">
            <rect x="40" y="56" width="250" height="560" rx="30" fill="url(#pc-body)" />
            <rect x="30" y="40" width="270" height="34" rx="14" fill="#3b0764" />
            <text x="165" y="32" textAnchor="middle" fontSize="17" fontWeight="800" letterSpacing="3" className="fill-primary-600">FINANCEAI</text>
            <circle cx="272" cy="57" r="8" fill={low ? '#f43f5e' : '#22c55e'} stroke="#fff" strokeOpacity=".5" strokeWidth="2" className={low ? 'pc-blink' : ''} />
            <rect x="62" y="88" width="206" height="84" rx="16" fill="#0b1220" />
            <text x="76" y="110" fontSize="11" letterSpacing="1" fill={fc ? '#5eead4' : low ? '#fda4af' : '#5eead4'}>
              {fc ? `${fc.name.toUpperCase()}${fc.budget > 0 ? ` · ${Math.round(pctOf(fc) * 100)}% OF BUDGET` : ''}` : low ? '⚠ LOW FUEL' : 'MONEY LEFT'}
            </text>
            <text x="256" y="156" fontSize="36" fontWeight="800" textAnchor="end" fontFamily="ui-monospace,Menlo,monospace"
              fill={fc ? col(fc.name) : low ? '#fda4af' : '#5eead4'}>
              {formatINR(fc ? fc.spent : left)}
            </text>
            <path d={arc(0, 1, GC.r)} fill="none" stroke="#ffffff22" strokeWidth="12" strokeLinecap="round" />
            <path d={arc(0.27, 1, GC.r)} fill="none" stroke="#5eead4" strokeWidth="8" strokeLinecap="round" />
            <path d={arc(0, 0.25, GC.r)} fill="none" stroke="#f43f5e" strokeWidth="8" strokeLinecap="round" />
            {[...Array(11)].map((_, k) => { const a = gp(k / 10, GC.r - 12), b = gp(k / 10, GC.r - (k % 5 ? 18 : 22)); return <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#fff" strokeOpacity=".6" strokeWidth={k % 5 ? 1.5 : 2.5} />; })}
            <text x={GC.x - GC.r - 4} y={GC.y + 20} fontSize="14" fontWeight="800" fill="#fda4af" textAnchor="middle">E</text>
            <text x={GC.x + GC.r + 4} y={GC.y + 20} fontSize="14" fontWeight="800" fill="#99f6e4" textAnchor="middle">F</text>
            <line x1={GC.x} y1={GC.y} x2={gp(f, GC.r - 10)[0]} y2={gp(f, GC.r - 10)[1]} stroke="#fff" strokeWidth="4" strokeLinecap="round" style={{ transition: 'all .8s' }} />
            <circle cx={GC.x} cy={GC.y} r="8" fill="#fff" />
            <text x={GC.x} y={GC.y + 34} fontSize="11" fill="#c4b5fd" textAnchor="middle" letterSpacing="2">MONEY LEFT</text>
            <text x="165" y="600" fontSize="12" fill="#c4b5fd" textAnchor="middle" letterSpacing="1">{formatINR(burn)} / day · {daysInMonth - day} days left</text>
            <rect x="282" y="258" width="22" height="90" rx="9" fill="#2e1065" />
          </g>

          {/* tank */}
          <rect x={tank.x} y={tank.y} width={tank.w} height={tank.h} rx="24" fill={glass} className="stroke-slate-400" strokeWidth="4" />
          <g clipPath="url(#pc-tank)">
            <rect x={tank.x} width={tank.w} y={tank.y + tank.h * (1 - f)} height={tank.h} fill={low ? 'url(#pc-liqlow)' : 'url(#pc-liq)'} style={{ transition: 'all .8s' }} />
            <rect x={tank.x} width={tank.w} y={tank.y + tank.h * (1 - f)} height="8" fill="#fff" opacity=".4" style={{ transition: 'all .8s' }} />
          </g>

          {/* cans */}
          {cats.map((c, i) => {
            const pct = pctOf(c), over = c.budget > 0 && c.spent > c.budget, dim = focus !== null && focus !== i, isSel = sel === i;
            const fh = CAN_H * clamp(pct), color = over ? crit : col(c.name);
            return (
              <g key={c.id} transform={`translate(${canX(i)} ${CAN_Y - (isSel ? 10 : 0)})`} opacity={dim ? 0.35 : 1} className="pc-can"
                tabIndex={0} role="button" aria-label={`${c.name}: ${formatINR(c.spent)}${c.budget > 0 ? ` of ${formatINR(c.budget)}` : ''}. Show expenses`}
                style={{ cursor: 'pointer', outline: 'none', transition: 'opacity .25s, transform .25s' }}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                onClick={(e) => box.show(c.id, e)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.showAtElement(c.id, e.currentTarget); } }}>
                <rect x={-CAN_W / 2} y={-CAN_H / 2} width={CAN_W} height={CAN_H} rx="22" fill={glass} />
                <g clipPath={`url(#pc-can-${i})`}>
                  <rect x={-CAN_W / 2} width={CAN_W} y={CAN_H / 2 - fh} height={fh + 2} fill={color} fillOpacity=".92" style={{ transition: 'all .8s' }} />
                  <rect x={-CAN_W / 2 + 9} y={-CAN_H / 2 + 14} width="8" height={CAN_H - 40} rx="4" fill="#fff" opacity=".35" />
                  {[0.25, 0.5, 0.75].map((q) => <line key={q} x1={CAN_W / 2 - 14} x2={CAN_W / 2} y1={CAN_H / 2 - CAN_H * q} y2={CAN_H / 2 - CAN_H * q} stroke="#fff" strokeOpacity=".7" strokeWidth="2" />)}
                </g>
                <rect x={-CAN_W / 2} y={-CAN_H / 2} width={CAN_W} height={CAN_H} rx="22" fill="none" className="stroke-slate-400" strokeWidth="4" style={over ? { stroke: crit } : undefined} />
                <rect x="-28" y={-CAN_H / 2 - 16} width="56" height="22" rx="8" fill={color} />
                {isSel && <rect x={-CAN_W / 2 - 7} y={-CAN_H / 2 - 7} width={CAN_W + 14} height={CAN_H + 14} rx="28" fill="none" stroke={color} strokeWidth="3" strokeDasharray="6 6" className="pc-ring" />}
                <text y={CAN_H / 2 + 30} fontSize="16" fontWeight="700" textAnchor="middle" className="fill-slate-800">{c.name}</text>
                <text y={CAN_H / 2 + 52} fontSize="14" fontWeight="700" textAnchor="middle" className={over ? 'fill-rose-600' : 'fill-slate-500'}>
                  {c.budget > 0 ? (over ? 'OVER BUDGET' : `${Math.round(pct * 100)}% used`) : 'no budget set'}
                </text>
              </g>
            );
          })}
        </svg>

        {selCat && <ExpensePopover cat={selCat} anchor={box.open.anchor} wrapRef={wrapRef} popRef={box.popRef} expenses={expenses} color={col(selCat.name)} onClose={box.close} onMore={onMore} />}
      </div>

      <p className="mt-1.5 text-xs text-slate-500">👆 Click any hose or can to see its expenses.</p>
      <PaceStatus left={left} spentTotal={spentTotal} overNames={overNames} />
    </div>
  );
}
