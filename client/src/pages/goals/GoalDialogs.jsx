import { useState, useEffect } from 'react';
import EntryModal from '../../components/entry/EntryModal.jsx';
import Lcd from '../../components/entry/Lcd.jsx';
import { formatINR } from '../../utils/currency.js';

const blank = () => ({ name: '', target: '', current: '', deadline: '', icon: '💰' });
const addMonths = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return d.toISOString().split('T')[0]; };
const monthsUntil = (iso) => { const d = new Date(iso), n = new Date(); return Math.max(1, (d.getFullYear() - n.getFullYear()) * 12 + d.getMonth() - n.getMonth()); };

export function NewGoalDialog({ open, onClose, onSubmit, icons }) {
  const [form, setForm] = useState(blank());
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setForm(blank()); }, [open]);
  const target = parseFloat(form.target) || 0, saved = parseFloat(form.current) || 0;
  const ready = target > 0 && form.name.trim();
  const perMonth = target > saved && form.deadline ? Math.ceil((target - saved) / monthsUntil(form.deadline)) : 0;
  const submit = async (e) => { e.preventDefault(); if (!ready) return; setBusy(true); try { await onSubmit(form); } finally { setBusy(false); } };

  return (
    <EntryModal open={open} onClose={onClose} labelledBy="goal-title">
      <form onSubmit={submit}>
        <Lcd id="goal-title" tone="goal" title="NEW SAVINGS GOAL" label={form.name.trim() ? `TARGET FOR ${form.name.trim().toUpperCase()}` : 'TARGET AMOUNT'}
          value={form.target} onChange={(v) => setForm({ ...form, target: v })} presets={[5000, 10000, 50000, 100000]} onClose={onClose} status="PLANNING" />
        <div className="p-5 space-y-5">
          <div>
            <span id="goal-icon-l" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Pick an icon</span>
            <div role="radiogroup" aria-labelledby="goal-icon-l" className="flex gap-2 overflow-x-auto pb-1">
              {icons.map((icon) => (
                <button key={icon} type="button" role="radio" aria-checked={form.icon === icon} onClick={() => setForm({ ...form, icon })}
                  className={`text-2xl w-12 h-12 shrink-0 rounded-2xl border-2 transition ${form.icon === icon ? 'border-teal-500 bg-teal-50 scale-105' : 'border-slate-200 bg-white hover:border-slate-300'}`}>{icon}</button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="goal-name" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">What are you saving for?</label>
            <input id="goal-name" type="text" placeholder="e.g. Emergency fund, Goa trip" className="input-premium" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="goal-current" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Already saved (₹)</label>
              <input id="goal-current" type="number" min="0" placeholder="0" className="input-premium" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} />
            </div>
            <div>
              <label htmlFor="goal-deadline" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Reach it by</label>
              <input id="goal-deadline" type="date" className="input-premium" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2 -mt-2" role="group" aria-label="Quick deadlines">
            {[[3, '3 months'], [6, '6 months'], [12, '1 year'], [24, '2 years']].map(([m, l]) => (
              <button key={m} type="button" onClick={() => setForm({ ...form, deadline: addMonths(m) })}
                className={`px-3 py-1 rounded-full text-xs font-semibold border transition ${form.deadline === addMonths(m) ? 'bg-teal-600 text-white border-teal-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}>{l}</button>
            ))}
          </div>
          {target > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700" aria-live="polite">
              {perMonth > 0
                ? <>Put aside about <b className="text-teal-700">{formatINR(perMonth)}</b> a month to get {formatINR(target)} by {new Date(form.deadline).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}.</>
                : form.deadline ? <>You've already saved enough for this goal.</> : <>Pick a date and I'll work out how much to save each month.</>}
            </div>
          )}
          <button type="submit" disabled={!ready || busy} className="premium-btn w-full py-3.5 text-base disabled:opacity-50">
            {busy ? 'Creating…' : ready ? `Create ${form.icon} ${form.name.trim()}` : 'Add a name and a target'}
          </button>
        </div>
      </form>
    </EntryModal>
  );
}

export function DepositDialog({ goal, onClose, onSubmit }) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAmount(''); }, [goal?.id]);
  const amt = parseFloat(amount) || 0;
  const cur = parseFloat(goal?.current || 0), tgt = parseFloat(goal?.target || 0);
  const after = cur + amt, remaining = Math.max(0, tgt - after), completes = tgt > 0 && after >= tgt;
  const submit = async (e) => { e.preventDefault(); if (amt <= 0) return; setBusy(true); try { await onSubmit(amt); } finally { setBusy(false); } };

  return (
    <EntryModal open={!!goal} onClose={onClose} labelledBy="dep-title">
      {goal && (
        <form onSubmit={submit}>
          <Lcd id="dep-title" tone="goal" title={`${goal.icon || '🎯'} DEPOSIT`} label={`ADDING TO ${goal.name.toUpperCase()}`}
            value={amount} onChange={setAmount} presets={[500, 1000, 5000, 10000]} onClose={onClose} status="READY" />
          <div className="p-5 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5" aria-live="polite">
              <div className="flex justify-between text-xs">
                <span className="font-semibold text-slate-700">{formatINR(cur)} saved</span>
                <span className="text-slate-500">goal {formatINR(tgt)}</span>
              </div>
              <div className="relative h-3 rounded-full bg-slate-200 overflow-hidden">
                <div className="absolute inset-y-0 left-0 bg-teal-600 transition-all" style={{ width: `${Math.min(100, tgt ? (cur / tgt) * 100 : 0)}%` }} />
                <div className="absolute inset-y-0 transition-all" style={{ left: `${Math.min(100, tgt ? (cur / tgt) * 100 : 0)}%`, width: `${Math.max(0, Math.min(100, tgt ? (after / tgt) * 100 : 0) - Math.min(100, tgt ? (cur / tgt) * 100 : 0))}%`, background: '#14b8a6', backgroundImage: 'repeating-linear-gradient(135deg,rgba(255,255,255,.55) 0 4px,transparent 4px 8px)' }} />
              </div>
              <div className="text-xs text-slate-600">
                {amt <= 0 ? `${Math.round(tgt ? (cur / tgt) * 100 : 0)}% there. Enter an amount to see what it does.`
                  : completes ? <b className="text-teal-700">This completes your goal. 🎉</b>
                    : <>After this: <b className="text-slate-800">{Math.round((after / tgt) * 100)}%</b>, {formatINR(remaining)} to go.</>}
              </div>
            </div>
            <button type="submit" disabled={amt <= 0 || busy} className="premium-btn w-full py-3.5 text-base disabled:opacity-50">
              {busy ? 'Depositing…' : amt > 0 ? `Deposit ${formatINR(amt)}` : 'Enter an amount'}
            </button>
          </div>
        </form>
      )}
    </EntryModal>
  );
}
