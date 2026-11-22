import { Sparkles } from 'lucide-react';
import EntryModal from '../../components/entry/EntryModal.jsx';
import Lcd from '../../components/entry/Lcd.jsx';
import { formatINR } from '../../utils/currency.js';
import { categoryIcons } from '../../utils/categories.js';

const Stat = ({ label, value, tone }) => (
  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-3">
    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
    <div className={`text-lg font-extrabold tabular-nums ${tone || 'text-slate-800'}`}>{value}</div>
  </div>
);

// "Recalibrate": set the total monthly ceiling and see the safe daily / weekly pace before applying.
export function RecalibrateDialog({ open, onClose, value, setValue, onSubmit, busy, monthlyIncome, metrics }) {
  const limit = parseFloat(value) || 0;
  const perDay = limit / (metrics.daysInMonth || 30);
  const burn = metrics.currentDailyBurn || 0;
  return (
    <EntryModal open={open} onClose={() => { if (!busy) onClose(); }} labelledBy="recal-title">
      <form onSubmit={onSubmit}>
        <Lcd id="recal-title" tone="budget" title="RECALIBRATE · MONTHLY CEILING" label="TOTAL SPENDING CEILING"
          value={value} onChange={setValue} presets={[1000, 5000, 10000]} onClose={onClose} status="SET LIMIT">
          {monthlyIncome > 0 && (
            <button type="button" onClick={() => setValue(String(monthlyIncome))}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-teal-400/20 hover:bg-teal-400/30 border border-teal-300/40 text-teal-100 transition">
              Match income {formatINR(monthlyIncome)}
            </button>
          )}
        </Lcd>
        <div className="p-5 space-y-4">
          <p className="text-sm text-slate-600">FinanceAI spreads this ceiling across your categories and recalculates how much you can safely spend each day.</p>
          {limit > 0 && (
            <div className="grid grid-cols-2 gap-3" aria-live="polite">
              <Stat label="Safe per day" value={formatINR(Math.round(perDay))} tone="text-teal-700" />
              <Stat label="Safe per week" value={formatINR(Math.round(perDay * 7))} />
              <div className="col-span-2 text-xs text-slate-500 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
                {burn > 0
                  ? (burn > perDay
                    ? <>You are spending <b className="text-rose-600">{formatINR(Math.round(burn))}/day</b> right now, which is above this pace.</>
                    : <>You are spending <b className="text-teal-700">{formatINR(Math.round(burn))}/day</b> right now, which is within this pace.</>)
                  : 'No spending recorded yet this month.'}
              </div>
            </div>
          )}
          <button type="submit" disabled={busy || limit <= 0} className="premium-btn w-full py-3.5 text-base flex items-center justify-center gap-2 disabled:opacity-50">
            <Sparkles size={16} /> {busy ? 'Calculating…' : limit > 0 ? `Set ceiling to ${formatINR(limit)}` : 'Enter a monthly ceiling'}
          </button>
        </div>
      </form>
    </EntryModal>
  );
}

// One category's monthly limit, with a live bar of what is already spent against the new limit.
export function LimitDialog({ budget, onClose, value, setValue, onSubmit, metrics }) {
  const limit = parseFloat(value) || 0;
  const spent = parseFloat(budget?.spent || 0);
  const pct = limit > 0 ? spent / limit : 0;
  const safeDaily = Math.max(0, Math.round((limit - spent) / (metrics.daysRemaining || 1)));
  const name = budget?.category_name || '';
  return (
    <EntryModal open={!!budget} onClose={onClose} labelledBy="limit-title">
      {budget && (
        <form onSubmit={onSubmit}>
          <Lcd id="limit-title" tone="budget" title={`${(categoryIcons[name] || '📦')} ${name.toUpperCase()} · MONTHLY LIMIT`} label={`${name.toUpperCase()} LIMIT`}
            value={value} onChange={setValue} presets={[500, 1000, 5000]} onClose={onClose} status="EDITING" />
          <div className="p-5 space-y-4">
            {limit > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5" aria-live="polite">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-700">Spent {formatINR(spent)}</span>
                  <span className={pct > 1 ? 'font-bold text-rose-600' : 'text-slate-500'}>
                    {pct > 1 ? `already over by ${formatINR(spent - limit)}` : `${Math.round(pct * 100)}% of ${formatINR(limit)}`}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div className="h-full transition-all" style={{ width: `${Math.min(100, pct * 100)}%`, background: pct > 1 ? '#e11d48' : '#7464db' }} />
                </div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500">Safe to spend per day</span>
                  <span className="font-bold text-slate-800 tabular-nums">{formatINR(safeDaily)}</span>
                </div>
              </div>
            )}
            <button type="submit" disabled={limit <= 0} className="premium-btn w-full py-3.5 text-base disabled:opacity-50">
              {limit > 0 ? `Save ${name} limit ${formatINR(limit)}` : 'Enter a limit'}
            </button>
          </div>
        </form>
      )}
    </EntryModal>
  );
}
