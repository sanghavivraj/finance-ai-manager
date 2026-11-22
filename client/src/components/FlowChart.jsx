import { useMemo, useRef, useState } from 'react';
import { formatINR } from '../utils/currency.js';
import { categoryColor, categoryIcons, statusColor } from '../utils/categories.js';
import { useTheme } from '../context/ThemeContext.jsx';
import ExpensePopover, { useExpenseBox, useMonthExpenses } from './ExpensePopover.jsx';
import PaceStatus from './PaceStatus.jsx';

// "Flow" view of the monthly money flow: the income tank on the left, one ribbon per category flowing to a card
// that shows how much of that category's budget is used. Click a ribbon or card to see its expenses.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const W = 1200, CARD_W = 280, CARD_H = 84, GAP = 26, TOP = 40;

export default function FlowChart({ income = 0, left = 0, spentTotal = 0, spending = [], budgets = [], refreshKey, onMore }) {
  const { theme, isDark } = useTheme();
  const wrapRef = useRef(null);
  const [hover, setHover] = useState(null);
  const box = useExpenseBox(wrapRef);
  const expenses = useMonthExpenses(refreshKey);

  const cats = useMemo(() => {
    const budgetBy = new Map(budgets.map((b) => [b.category_id, parseFloat(b.amount || 0)]));
    return spending
      .map((s) => ({ id: s.category_id, name: s.category_name, spent: parseFloat(s.spent || 0), budget: budgetBy.get(s.category_id) || 0 }))
      .filter((c) => c.spent > 0 || c.budget > 0)
      .sort((a, b) => b.spent - a.spent || b.budget - a.budget);
  }, [spending, budgets]);

  const n = cats.length;
  if (n === 0) return <div className="text-center text-slate-500 py-12 text-sm">Add income and expenses to see where your money flows.</div>;

  const H = Math.max(560, TOP * 2 + n * (CARD_H + GAP));
  const cardX = W - CARD_W - 60, cardY = (i) => TOP + i * (CARD_H + GAP) + CARD_H / 2;
  const tank = { x: 80, y: 100, w: 150, h: H - 210 };
  const f = income > 0 ? clamp(left / income) : 0;
  const low = f < 0.25;
  const maxSpent = Math.max(1, ...cats.map((c) => c.spent));
  const crit = statusColor('critical', theme);
  const col = (name) => categoryColor(name, theme);
  const surface = isDark ? '#1a1a19' : '#ffffff';
  const glass = isDark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.6)';
  const track = isDark ? '#33332f' : '#e6e5e0';

  const sel = box.open ? cats.findIndex((c) => c.id === box.open.key) : -1;
  const selCat = sel >= 0 ? cats[sel] : null;
  const focus = hover !== null ? hover : (sel >= 0 ? sel : null);
  const overNames = cats.filter((c) => c.budget > 0 && c.spent > c.budget && !['savings', 'investments'].includes(c.name.toLowerCase())).map((c) => c.name);

  const ribbon = (i) => {
    const sx = tank.x + tank.w, sy = tank.y + tank.h / 2 - 20, ex = cardX, ey = cardY(i), dx = ex - sx;
    return `M${sx} ${sy} C${sx + dx * 0.5} ${sy} ${ex - dx * 0.4} ${ey} ${ex} ${ey}`;
  };

  return (
    <div>
      <div ref={wrapRef} className="relative overflow-visible">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Flow chart: income tank and spending by category">
          <defs>
            <linearGradient id="fc-liq" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6ee7d3" /><stop offset="1" stopColor="#0f9f8f" /></linearGradient>
            <linearGradient id="fc-liqlow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fda4af" /><stop offset="1" stopColor="#e11d48" /></linearGradient>
            <clipPath id="fc-tank"><rect x={tank.x} y={tank.y} width={tank.w} height={tank.h} rx="24" /></clipPath>
          </defs>

          {/* ribbons */}
          {cats.map((c, i) => {
            const dim = focus !== null && focus !== i, d = ribbon(i), isSel = sel === i;
            const w = Math.max(6, (c.spent / maxSpent) * 40) + (isSel ? 3 : 0);
            return (
              <g key={c.id} opacity={dim ? 0.2 : 1} style={{ transition: 'opacity .25s' }}>
                <path d={d} fill="none" stroke={col(c.name)} strokeOpacity=".85" strokeWidth={w} strokeLinecap="round" />
                <path d={d} fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeDasharray="2 14" className="pc-flow" pointerEvents="none" />
                <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(w + 12, 24)} strokeLinecap="round" pointerEvents="stroke" style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={(e) => box.show(c.id, e)} />
              </g>
            );
          })}

          {/* income tank */}
          <text x={tank.x + tank.w / 2} y={tank.y - 14} textAnchor="middle" fontSize="15" fontWeight="700" className="fill-slate-800">Income {formatINR(income)}</text>
          <rect x={tank.x} y={tank.y} width={tank.w} height={tank.h} rx="24" fill={glass} className="stroke-slate-400" strokeWidth="4" />
          <g clipPath="url(#fc-tank)">
            <rect x={tank.x} width={tank.w} y={tank.y + tank.h * (1 - f)} height={tank.h} fill={low ? 'url(#fc-liqlow)' : 'url(#fc-liq)'} style={{ transition: 'all .8s' }} />
            <rect x={tank.x} width={tank.w} y={tank.y + tank.h * (1 - f)} height="8" fill="#fff" opacity=".4" style={{ transition: 'all .8s' }} />
          </g>
          <text x={tank.x + tank.w / 2} y={tank.y + tank.h + 30} textAnchor="middle" fontSize="14" className="fill-slate-500">Left {formatINR(left)}</text>

          {/* category cards */}
          {cats.map((c, i) => {
            const pct = c.budget > 0 ? c.spent / c.budget : c.spent / maxSpent, over = c.budget > 0 && c.spent > c.budget;
            const dim = focus !== null && focus !== i, color = col(c.name), cy = cardY(i);
            return (
              <g key={c.id} transform={`translate(${cardX} ${cy})`} opacity={dim ? 0.35 : 1} tabIndex={0} role="button"
                aria-label={`${c.name}: ${formatINR(c.spent)}${c.budget > 0 ? ` of ${formatINR(c.budget)}` : ''}. Show expenses`}
                className="pc-can" style={{ cursor: 'pointer', outline: 'none', transition: 'opacity .25s' }}
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                onClick={(e) => box.show(c.id, e)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.showAtElement(c.id, e.currentTarget); } }}>
                <rect x="0" y={-CARD_H / 2} width={CARD_W} height={CARD_H} rx="18" fill={surface} stroke={color} strokeWidth={sel === i ? 4 : 2.5} />
                <circle cx="24" cy="-14" r="8" fill={color} />
                <text x="42" y="-9" fontSize="16" fontWeight="700" className="fill-slate-800">{categoryIcons[c.name] ? `${categoryIcons[c.name]} ` : ''}{c.name}</text>
                <text x={CARD_W - 16} y="-9" fontSize="16" fontWeight="800" textAnchor="end" className="fill-slate-800" style={over ? { fill: crit } : undefined}>
                  {c.budget > 0 ? `${Math.round(pct * 100)}%` : ''}
                </text>
                <text x="16" y="20" fontSize="13" className="fill-slate-500">
                  {c.budget > 0 ? `${formatINR(c.spent)} of ${formatINR(c.budget)}` : `${formatINR(c.spent)} · no budget set`}
                </text>
                <rect x="16" y="28" width={CARD_W - 32} height="7" rx="3.5" fill={track} />
                <rect x="16" y="28" width={(CARD_W - 32) * clamp(pct)} height="7" rx="3.5" fill={over ? crit : color} style={{ transition: 'all .8s' }} />
              </g>
            );
          })}
        </svg>
        {selCat && <ExpensePopover cat={selCat} anchor={box.open.anchor} wrapRef={wrapRef} popRef={box.popRef} expenses={expenses} color={col(selCat.name)} onClose={box.close} onMore={onMore} />}
      </div>
      <p className="mt-1.5 text-xs text-slate-500">👆 Click any ribbon or card to see its expenses.</p>
      <PaceStatus left={left} spentTotal={spentTotal} overNames={overNames} />
    </div>
  );
}
