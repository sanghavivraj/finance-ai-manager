import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import api from '../services/api.js';
import { formatINR } from '../utils/currency.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// This month's individual expenses (used by the little "what did I spend on?" box in both charts).
export function useMonthExpenses(refreshKey) {
  const [expenses, setExpenses] = useState([]);
  useEffect(() => {
    let alive = true;
    api.get('/expenses', { params: { limit: 2000 } }).then((r) => {
      if (!alive) return;
      const now = new Date(), y = now.getFullYear(), m = now.getMonth();
      setExpenses((r.data || []).filter((e) => { const d = new Date(e.date); return d.getFullYear() === y && d.getMonth() === m; }));
    }).catch(() => {});
    return () => { alive = false; };
  }, [refreshKey]);
  return expenses;
}

// Which category's box is open, and where it was clicked (as a fraction of the chart so it survives resizes).
export function useExpenseBox(wrapRef) {
  const [open, setOpen] = useState(null);           // { key, anchor }
  const popRef = useRef(null);
  const show = useCallback((key, e) => {
    e.stopPropagation();
    const r = wrapRef.current.getBoundingClientRect();
    const anchor = { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
    setOpen((o) => (o && o.key === key ? null : { key, anchor }));
  }, [wrapRef]);
  const showAtElement = useCallback((key, el) => {          // keyboard: anchor on the element
    const r = el.getBoundingClientRect(), w = wrapRef.current.getBoundingClientRect();
    setOpen((o) => (o && o.key === key ? null : { key, anchor: { x: (r.left + r.width / 2 - w.left) / w.width, y: (r.top - w.top) / w.height } }));
  }, [wrapRef]);
  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    const onDoc = (e) => { if (!popRef.current?.contains(e.target)) setOpen(null); };
    const onEsc = (e) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onEsc);
    return () => { document.removeEventListener('click', onDoc); document.removeEventListener('keydown', onEsc); };
  }, []);
  return { open, show, showAtElement, close, popRef };
}

export default function ExpensePopover({ cat, anchor, wrapRef, popRef, expenses, color, onClose, onMore }) {
  const list = useMemo(() => expenses
    .filter((e) => e.category_id === cat.id)
    .sort((a, b) => new Date(b.date) - new Date(a.date)), [expenses, cat.id]);
  const [pos, setPos] = useState({ left: 0, top: 0, arrowX: 20, above: true, ready: false });
  useLayoutEffect(() => {
    if (!popRef.current || !wrapRef.current) return;
    const W = wrapRef.current.clientWidth, H = wrapRef.current.clientHeight;
    const pw = popRef.current.offsetWidth, ph = popRef.current.offsetHeight, ax = anchor.x * W, ay = anchor.y * H;
    const left = clamp(ax - pw / 2, 8, Math.max(8, W - pw - 8)), above = ay > ph + 34;
    setPos({ left, top: clamp(above ? ay - ph - 14 : ay + 14, 4, Math.max(4, H - ph - 4)), arrowX: clamp(ax - left - 6, 16, pw - 28), above, ready: true });
  }, [anchor, list.length, popRef, wrapRef]);

  const over = cat.budget > 0 && cat.spent > cat.budget;
  return (
    <div ref={popRef} role="dialog" aria-label={`${cat.name} expenses`} onClick={(e) => e.stopPropagation()}
      className="absolute z-10 w-[290px] max-w-[calc(100%-16px)] bg-white border border-slate-200 rounded-2xl shadow-xl px-3 pt-2.5 pb-2"
      style={{ left: pos.left, top: pos.top, visibility: pos.ready ? 'visible' : 'hidden' }}>
      <span className="absolute w-3 h-3 bg-white border-slate-200 rotate-45"
        style={{ left: pos.arrowX, ...(pos.above ? { bottom: -7, borderRightWidth: 1, borderBottomWidth: 1 } : { top: -7, borderLeftWidth: 1, borderTopWidth: 1 }) }} />
      <div className="relative flex items-center gap-2">
        <span className="w-3 h-3 rounded-full" style={{ background: color }} />
        <b className="text-[15px] text-slate-800">{cat.name}</b>
        <span className={`text-xs ${over ? 'text-rose-600' : 'text-slate-500'}`}>
          {cat.budget > 0 ? `${Math.round((cat.spent / cat.budget) * 100)}% of budget${over ? ' · over' : ''}` : 'no budget set'}
        </span>
        <button onClick={onClose} aria-label="Close" className="ml-auto text-slate-500 hover:text-slate-800 text-base leading-none px-1">✕</button>
      </div>
      <div className="relative mt-1.5 max-h-[178px] overflow-auto">
        {list.length === 0 && <div className="text-sm text-slate-500 py-3">No expenses recorded this month.</div>}
        {list.map((e) => (
          <div key={e.id} className="grid grid-cols-[34px_1fr_auto] gap-2 py-1.5 border-t border-slate-100 text-[13px]">
            <span className="text-slate-500">D{new Date(e.date).getDate()}</span>
            <span className="text-slate-700 truncate">{e.item_name || e.merchant || e.description || 'Expense'}</span>
            <span className="font-bold text-slate-800 tabular-nums">{formatINR(e.amount)}</span>
          </div>
        ))}
      </div>
      <div className="relative flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-1.5 mt-0.5">
        <span>{list.length} expense{list.length === 1 ? '' : 's'}</span>
        <b className="text-slate-800">{formatINR(cat.spent)}{cat.budget > 0 ? ` of ${formatINR(cat.budget)}` : ''}</b>
      </div>
      {onMore && list.length > 0 && (
        <button onClick={() => { onClose(); onMore(cat); }} className="relative mt-1 text-xs font-semibold text-primary-600 hover:underline">By merchant ›</button>
      )}
    </div>
  );
}
