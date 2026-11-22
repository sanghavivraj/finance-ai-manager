import { useState, useEffect, useMemo } from 'react';
import api from '../services/api.js';
import { Check } from 'lucide-react';
import toast from 'react-hot-toast';
import Lcd from './entry/Lcd.jsx';
import useMonthSummary, { isThisMonth } from './entry/useMonthSummary.js';
import { formatINR } from '../utils/currency.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { useRefreshMoney } from '../lib/queries.js';

const today = () => new Date().toISOString().split('T')[0];
const blank = () => ({ source: '', amount: '', date: today(), is_salary: false });
const SOURCES = ['Salary', 'Freelance', 'Business', 'Interest', 'Gift', 'Refund'];
const clamp = (v) => Math.min(1, Math.max(0, v));

function MiniTank({ f, label, accent, empty }) {
  const h = 58 * clamp(f);
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="40" height="66" viewBox="0 0 40 66" aria-hidden="true">
        <clipPath id={`mt-${label}`}><rect x="3" y="3" width="34" height="60" rx="10" /></clipPath>
        <rect x="3" y="3" width="34" height="60" rx="10" fill={empty} />
        <g clipPath={`url(#mt-${label})`}><rect x="3" y={63 - h} width="34" height={h} fill={accent} style={{ transition: 'all .5s' }} /></g>
        <rect x="3" y="3" width="34" height="60" rx="10" fill="none" stroke={accent} strokeWidth="2" />
      </svg>
      <span className="text-[10px] font-bold tracking-wide text-slate-500">{label}</span>
    </div>
  );
}

export default function IncomeEntryForm({ editing, onDone, onClose }) {
  const { isDark } = useTheme();
  const refreshMoney = useRefreshMoney();
  const [form, setForm] = useState(blank());
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const summary = useMonthSummary();

  useEffect(() => {
    setForm(editing
      ? { source: editing.source, amount: editing.amount.toString(), date: new Date(editing.date).toISOString().split('T')[0], is_salary: !!editing.is_salary }
      : blank());
  }, [editing]);

  const amt = parseFloat(form.amount) || 0;
  const ready = amt > 0 && form.source.trim() && form.date;

  const impact = useMemo(() => {
    if (!summary || amt <= 0 || !isThisMonth(form.date)) return null;
    const old = editing && isThisMonth(editing.date) ? parseFloat(editing.amount) : 0;
    const income0 = parseFloat(summary.income || 0) - old, left0 = parseFloat(summary.remaining || 0) - old;
    const income1 = income0 + amt, left1 = left0 + amt;
    return { income0, left0, income1, left1, f0: income0 > 0 ? left0 / income0 : 0, f1: income1 > 0 ? left1 / income1 : 0 };
  }, [summary, amt, form.date, editing]);

  const submit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setLoading(true);
    try {
      if (editing) {
        await api.put(`/incomes/${editing.id}`, form);
        toast.success('Income updated');
      } else {
        await api.post('/incomes', form);
        toast.success(`${formatINR(amt)} added to your tank`, { icon: '⛽' });
      }
      setDone(true);
      refreshMoney();
      setTimeout(() => onDone({ created: !editing, amount: amt }), 650);
    } catch {
      toast.error(editing ? 'Failed to update income' : 'Failed to add income');
      setLoading(false);
    }
  };

  const pickSource = (s) => setForm({ ...form, source: s, is_salary: s === 'Salary' ? true : form.is_salary && form.source === 'Salary' ? false : form.is_salary });

  return (
    <form onSubmit={submit} className="relative">
      <Lcd
        id="inc-title" tone="income" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })}
        title={editing ? 'EDIT INCOME' : 'REFUEL · NEW INCOME'}
        label={form.source.trim() ? `FILLING FROM ${form.source.trim().toUpperCase()}` : 'ENTER AMOUNT'}
        status={editing ? 'EDITING' : 'READY'}
        presets={[1000, 5000, 10000, 50000]} onClose={onClose}
      />

      <div className="p-5 space-y-5">
        <div>
          <label htmlFor="inc-source" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Where from?</label>
          <div className="flex flex-wrap gap-2 mb-2.5" role="group" aria-label="Common sources">
            {SOURCES.map((s) => (
              <button key={s} type="button" aria-pressed={form.source === s} onClick={() => pickSource(s)}
                className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border transition ${form.source === s ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}>{s}</button>
            ))}
          </div>
          <input id="inc-source" type="text" placeholder="or type it: Monthly salary, Side project…" className="input-premium" value={form.source}
            onChange={(e) => setForm({ ...form, source: e.target.value })} required />
        </div>

        {impact && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center gap-4" aria-live="polite">
            <MiniTank f={impact.f0} label="NOW" accent="#94a3b8" empty={isDark ? '#2c2c2a' : '#f1f1ee'} />
            <span className="text-slate-400 text-xl" aria-hidden="true">→</span>
            <MiniTank f={impact.f1} label="AFTER" accent="#0f9f8f" empty={isDark ? '#2c2c2a' : '#f1f1ee'} />
            <div className="flex-1 min-w-0 text-xs space-y-1">
              <div className="flex justify-between gap-2"><span className="text-slate-500">Money left</span><span className="font-bold text-slate-800 tabular-nums">{formatINR(impact.left0)} → {formatINR(impact.left1)}</span></div>
              <div className="flex justify-between gap-2"><span className="text-slate-500">Income this month</span><span className="font-bold text-slate-800 tabular-nums">{formatINR(impact.income0)} → {formatINR(impact.income1)}</span></div>
            </div>
          </div>
        )}
        {amt > 0 && summary && !impact && (
          <p className="text-xs text-slate-500 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">This one belongs to another month, so this month's numbers won't change.</p>
        )}

        <div>
          <label htmlFor="inc-date" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date received</label>
          <input id="inc-date" type="date" className="input-premium" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
        </div>

        <label htmlFor="is_salary" className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 px-4 py-3 cursor-pointer hover:border-slate-300 transition">
          <span>
            <span className="block text-sm font-semibold text-slate-800">This is my monthly salary</span>
            <span className="block text-xs text-slate-500">It is added again automatically at the start of every month.</span>
          </span>
          <input id="is_salary" type="checkbox" role="switch" checked={form.is_salary} onChange={(e) => setForm({ ...form, is_salary: e.target.checked })} className="sr-only peer" />
          <span aria-hidden="true" className="relative shrink-0 w-11 h-6 rounded-full bg-slate-300 peer-checked:bg-teal-600 transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500" />
        </label>

        <button type="submit" disabled={!ready || loading || done} className="premium-btn w-full py-3.5 text-base disabled:opacity-50 disabled:cursor-not-allowed">
          {loading ? 'Saving…' : editing ? 'Save changes' : ready ? `Add ${formatINR(amt)} to my tank` : 'Enter an amount and where it came from'}
        </button>
      </div>

      {done && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/92 backdrop-blur-sm" role="status">
          <div className="w-16 h-16 rounded-full flex items-center justify-center text-white" style={{ background: '#0f9f8f' }}><Check size={34} strokeWidth={3} /></div>
          <p className="text-lg font-bold text-slate-800">{editing ? 'Updated' : 'Tank refuelled'}</p>
        </div>
      )}
    </form>
  );
}
