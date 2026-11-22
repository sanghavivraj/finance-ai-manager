import { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../services/api.js';
import { Camera, Check } from 'lucide-react';
import toast from 'react-hot-toast';
import ReceiptUploader from './ReceiptUploader.jsx';
import Lcd from './entry/Lcd.jsx';
import useMonthSummary, { isThisMonth } from './entry/useMonthSummary.js';
import { categoryColor, categoryIcons, statusColor } from '../utils/categories.js';
import { formatINR } from '../utils/currency.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { useCategories, useRefreshMoney } from '../lib/queries.js';

const today = () => new Date().toISOString().split('T')[0];
const blank = () => ({ amount: '', category_id: '', date: today(), description: '', merchant: '', payment_method: 'upi' });
const PAY = [['upi', 'UPI'], ['card', 'Card'], ['cash', 'Cash'], ['netbanking', 'Net banking']];
const MOODS = [['happy', '😊', 'Happy'], ['normal', '😐', 'Normal'], ['stressed', '😔', 'Stressed'], ['tired', '😴', 'Tired'], ['excited', '🤩', 'Excited']];
const clamp = (v) => Math.min(1, Math.max(0, v));

// A mini fuel can that is filled to the % of the category's budget already used.
function Can({ pct, color, over, selected, empty }) {
  const h = 26 * clamp(pct);
  return (
    <svg width="26" height="34" viewBox="0 0 26 34" aria-hidden="true" className={`transition-transform ${selected ? '-translate-y-0.5' : ''}`}>
      <rect x="8" y="0" width="10" height="5" rx="2" fill={color} />
      <clipPath id={`cc-${color.slice(1)}-${selected ? 's' : 'n'}`}><rect x="2" y="6" width="22" height="26" rx="6" /></clipPath>
      <rect x="2" y="6" width="22" height="26" rx="6" fill={empty} />
      <g clipPath={`url(#cc-${color.slice(1)}-${selected ? 's' : 'n'})`}><rect x="2" y={32 - h} width="22" height={h} fill={over ? '#e11d48' : color} /></g>
      <rect x="2" y="6" width="22" height="26" rx="6" fill="none" stroke={over ? '#e11d48' : color} strokeWidth="1.8" />
    </svg>
  );
}

export default function ExpenseForm({ onAdded, editingExpense, onEditComplete, onClose }) {
  const { theme, isDark } = useTheme();
  const [form, setForm] = useState(blank());
  const [mood, setMood] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const categories = useCategories().data || [];
  const refreshMoney = useRefreshMoney();
  const [showScanner, setShowScanner] = useState(false);
  const summary = useMonthSummary();


  useEffect(() => {
    if (editingExpense) {
      const cleanDesc = (editingExpense.description || '').replace(/^telegram:\s*/i, '').trim();
      setForm({
        amount: editingExpense.amount.toString(),
        category_id: editingExpense.category_id.toString(),
        date: new Date(editingExpense.date).toISOString().split('T')[0],
        description: cleanDesc,
        merchant: editingExpense.merchant || '',
        payment_method: editingExpense.payment_method || 'upi',
      });
      setMood(editingExpense.mood || '');
      setShowScanner(false);
    } else {
      setForm(blank());
      setMood('');
    }
  }, [editingExpense]);

  const handleReceiptParsed = (parsed) => {
    setForm((prev) => ({
      ...prev,
      amount: parsed.amount ? parsed.amount.toString() : prev.amount,
      category_id: parsed.category_id ? parsed.category_id.toString() : prev.category_id,
      merchant: parsed.merchant || prev.merchant,
      description: parsed.description || prev.description,
      date: parsed.date || prev.date,
    }));
    setShowScanner(false);
  };

  // "Usually Food": what this user normally files this merchant under (learned from their own entries and corrections)
  const [merchantQuery, setMerchantQuery] = useState('');
  useEffect(() => { const t = setTimeout(() => setMerchantQuery(form.merchant.trim()), 400); return () => clearTimeout(t); }, [form.merchant]);
  const suggestion = useQuery({
    queryKey: ['suggest', merchantQuery],
    queryFn: () => api.get('/expenses/suggest', { params: { merchant: merchantQuery } }).then((r) => r.data.suggestion),
    enabled: merchantQuery.length >= 3, staleTime: 60_000,
  }).data;

  const amt = parseFloat(form.amount) || 0;
  const cat = categories.find((c) => String(c.id) === String(form.category_id));
  const ready = amt > 0 && !!cat && !!form.date;

  // ---- live preview: what this expense does to its category budget and to "money left"
  const impact = useMemo(() => {
    if (!summary || !cat || !isThisMonth(form.date)) return null;
    const old = editingExpense && isThisMonth(editingExpense.date) ? parseFloat(editingExpense.amount) : 0;
    const sameCat = editingExpense && String(editingExpense.category_id) === String(cat.id);
    const spentNow = parseFloat(summary.spending?.find((s) => s.category_id === cat.id)?.spent || 0) - (sameCat ? old : 0);
    const budget = parseFloat(summary.budgets?.find((b) => b.category_id === cat.id)?.amount || 0);
    const leftBefore = parseFloat(summary.remaining || 0) + old;
    return { spentNow, spentAfter: spentNow + amt, budget, leftBefore, leftAfter: leftBefore - amt };
  }, [summary, cat, form.date, amt, editingExpense]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!ready) return;
    setLoading(true);
    try {
      const payload = { ...form, amount: amt, mood: mood || null };
      if (editingExpense) {
        await api.put(`/expenses/${editingExpense.id}`, payload);
        toast.success('Expense updated');
      } else {
        await api.post('/expenses', payload);
        toast.success(`${formatINR(amt)} logged under ${cat.name}`);
      }
      setDone(true);
      refreshMoney();
      setTimeout(() => (editingExpense ? onEditComplete() : onAdded()), 650);
    } catch {
      toast.error(editingExpense ? 'Failed to update expense' : 'Failed to add expense');
      setLoading(false);
    }
  };

  const crit = statusColor('critical', theme);

  return (
    <form onSubmit={handleSubmit} className="relative">
      <Lcd
        id="exp-title" tone="expense" value={form.amount} onChange={(v) => setForm({ ...form, amount: v })}
        title={editingExpense ? 'EDIT EXPENSE' : 'NEW EXPENSE'}
        label={cat ? `SPENDING ON ${cat.name.toUpperCase()}` : 'ENTER AMOUNT'}
        status={editingExpense ? 'EDITING' : 'READY'}
        presets={[100, 500, 1000, 5000]} onClose={onClose}
      />

      <div className="p-5 space-y-5">
        {!editingExpense && (showScanner ? (
          <ReceiptUploader onParsed={handleReceiptParsed} onCancel={() => setShowScanner(false)} />
        ) : (
          <button type="button" onClick={() => setShowScanner(true)}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-dashed border-slate-300 hover:border-primary-400 text-xs font-semibold text-slate-600 hover:text-primary-700 transition">
            <Camera size={15} /> Fill it from a receipt photo
          </button>
        ))}

        {/* Category: fuel cans filled to the budget already used */}
        <fieldset>
          <legend className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Where did it go?</legend>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {categories.map((c) => {
              const budget = parseFloat(summary?.budgets?.find((b) => b.category_id === c.id)?.amount || 0);
              const spent = parseFloat(summary?.spending?.find((s) => s.category_id === c.id)?.spent || 0);
              const pct = budget > 0 ? spent / budget : 0, over = budget > 0 && spent > budget;
              const selected = String(form.category_id) === String(c.id), color = categoryColor(c.name, theme);
              return (
                <label key={c.id} className={`relative cursor-pointer rounded-2xl border-2 px-2 py-2 flex flex-col items-center gap-1 text-center transition select-none ${selected ? 'bg-white shadow-md' : 'border-slate-200 hover:border-slate-300 bg-white'}`}
                  style={selected ? { borderColor: color } : undefined}>
                  <input type="radio" name="exp-category" value={c.id} checked={selected} onChange={() => setForm({ ...form, category_id: String(c.id) })} className="sr-only" required />
                  <Can pct={pct} color={color} over={over} selected={selected} empty={isDark ? '#2c2c2a' : '#f1f1ee'} />
                  <span className="text-[12px] font-bold text-slate-800 leading-tight">{categoryIcons[c.name] ? `${categoryIcons[c.name]} ` : ''}{c.name}</span>
                  <span className="text-[10px] text-slate-500">{budget > 0 ? `${Math.round(pct * 100)}% used` : 'no budget'}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Live effect */}
        {impact && amt > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-2.5" aria-live="polite">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-semibold text-slate-700">{cat.name}</span>
                <span className={impact.budget > 0 && impact.spentAfter > impact.budget ? 'font-bold' : 'text-slate-500'} style={impact.budget > 0 && impact.spentAfter > impact.budget ? { color: crit } : undefined}>
                  {impact.budget > 0
                    ? (impact.spentAfter > impact.budget ? `over budget by ${formatINR(impact.spentAfter - impact.budget)}` : `${Math.round((impact.spentAfter / impact.budget) * 100)}% of ${formatINR(impact.budget)}`)
                    : 'no budget set'}
                </span>
              </div>
              <div className="relative h-2.5 rounded-full bg-slate-200 overflow-hidden">
                {impact.budget > 0 ? (
                  <>
                    <div className="absolute inset-y-0 left-0 transition-all" style={{ width: `${clamp(impact.spentNow / impact.budget) * 100}%`, background: categoryColor(cat.name, theme) }} />
                    <div className="absolute inset-y-0 transition-all" style={{
                      left: `${clamp(impact.spentNow / impact.budget) * 100}%`,
                      width: `${(clamp(impact.spentAfter / impact.budget) - clamp(impact.spentNow / impact.budget)) * 100}%`,
                      background: impact.spentAfter > impact.budget ? crit : categoryColor(cat.name, theme),
                      backgroundImage: 'repeating-linear-gradient(135deg,rgba(255,255,255,.55) 0 4px,transparent 4px 8px)',
                    }} />
                  </>
                ) : <div className="absolute inset-0 bg-slate-300" />}
              </div>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-500">Money left this month</span>
              <span className="font-bold text-slate-800 tabular-nums">{formatINR(impact.leftBefore)} → <span style={impact.leftAfter < 0 ? { color: crit } : undefined}>{formatINR(impact.leftAfter)}</span></span>
            </div>
          </div>
        )}
        {amt > 0 && cat && !impact && summary && (
          <p className="text-xs text-slate-500 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">This one belongs to another month, so this month's numbers won't change.</p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="exp-merchant" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Paid to</label>
            <input id="exp-merchant" type="text" placeholder="e.g. Zomato" className="input-premium" value={form.merchant} onChange={(e) => setForm({ ...form, merchant: e.target.value })} />
            {suggestion && String(suggestion.category_id) !== String(form.category_id) && merchantQuery === form.merchant.trim() && (
              <button type="button" onClick={() => setForm({ ...form, category_id: String(suggestion.category_id) })}
                className="mt-1.5 text-xs font-semibold text-primary-700 bg-primary-50 hover:bg-primary-100 border border-primary-200 rounded-full px-3 py-1 transition">
                Usually {suggestion.name}{suggestion.hits > 1 ? ` (${suggestion.hits}×)` : ''}. Use it
              </button>
            )}
          </div>
          <div>
            <label htmlFor="exp-date" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Date</label>
            <input id="exp-date" type="date" className="input-premium" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          </div>
        </div>

        <div>
          <span id="exp-pay-l" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Paid with</span>
          <div role="radiogroup" aria-labelledby="exp-pay-l" className="flex flex-wrap gap-2">
            {PAY.map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={form.payment_method === v} onClick={() => setForm({ ...form, payment_method: v })}
                className={`px-3.5 py-1.5 rounded-full text-sm font-semibold border transition ${form.payment_method === v ? 'bg-primary-600 text-white border-primary-600' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}>{l}</button>
            ))}
          </div>
        </div>

        <div>
          <span id="exp-mood-l" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Mood when you paid <span className="normal-case font-normal">(optional)</span></span>
          <div role="group" aria-labelledby="exp-mood-l" className="flex gap-2">
            {MOODS.map(([v, emoji, label]) => (
              <button key={v} type="button" title={label} aria-label={label} aria-pressed={mood === v} onClick={() => setMood(mood === v ? '' : v)}
                className={`flex-1 py-1.5 rounded-xl border-2 text-xl transition ${mood === v ? 'border-primary-500 bg-primary-50 scale-105' : 'border-slate-200 bg-white hover:border-slate-300'}`}>{emoji}</button>
            ))}
          </div>
        </div>

        <button type="submit" disabled={!ready || loading || done} className="premium-btn w-full py-3.5 text-base disabled:opacity-50 disabled:cursor-not-allowed">
          {loading ? 'Saving…' : editingExpense ? 'Save changes' : ready ? `Log ${formatINR(amt)} under ${cat.name}` : 'Enter an amount and pick a category'}
        </button>
      </div>

      {done && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-white/92 backdrop-blur-sm" role="status">
          <div className="w-16 h-16 rounded-full flex items-center justify-center text-white" style={{ background: '#0f9f8f' }}><Check size={34} strokeWidth={3} /></div>
          <p className="text-lg font-bold text-slate-800">{editingExpense ? 'Updated' : 'Logged'}</p>
        </div>
      )}
    </form>
  );
}
