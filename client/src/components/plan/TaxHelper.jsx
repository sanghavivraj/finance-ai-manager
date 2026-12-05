import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Landmark, Plus, X, Info } from 'lucide-react';
import api from '../../services/api.js';
import { formatINR } from '../../utils/currency.js';

// Tax helper (India): tax-saving items this tax year, limits used and left. Old tax regime only; guidance, not advice.
export default function TaxHelper() {
  const qc = useQueryClient();
  const [opts, setOpts] = useState({ senior: false, parents: 'none' });
  const q = useQuery({ queryKey: ['tax', opts], queryFn: () => api.get('/tax', { params: opts }).then((r) => r.data) });
  const [form, setForm] = useState({ section: '80C', label: '', amount: '' });
  const refresh = () => qc.invalidateQueries({ queryKey: ['tax'] });
  const add = async (e) => {
    e.preventDefault();
    try { await api.post('/tax/items', { section: form.section, label: form.label, amount: Number(form.amount) }); setForm({ ...form, label: '', amount: '' }); refresh(); }
    catch (err) { toast.error(err.response?.data?.error || 'Could not add it'); }
  };
  const exclude = async (id) => { await api.post(`/tax/exclude/${id}`).catch(() => toast.error('Could not remove it')); refresh(); };
  const removeItem = async (id) => { await api.delete(`/tax/items/${id}`).catch(() => toast.error('Could not remove it')); refresh(); };
  const t = q.data;
  const input = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800';

  return (
    <section className="glass-card p-5 sm:p-6 space-y-4" aria-label="Tax helper">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-bold text-slate-800"><Landmark size={18} className="text-primary-600" /> Tax helper {t && <span className="text-sm font-normal text-slate-500">· tax year {t.taxYear.label} · {t.daysLeft} days to 31 March</span>}</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <label className="flex items-center gap-1"><input type="checkbox" checked={opts.senior} onChange={(e) => setOpts({ ...opts, senior: e.target.checked })} /> I am 60+</label>
          <select aria-label="Parents" value={opts.parents} onChange={(e) => setOpts({ ...opts, parents: e.target.value })} className="rounded-lg border border-slate-200 bg-white px-2 py-1">
            <option value="none">Parents: not covered</option><option value="yes">Parents covered</option><option value="senior">Parents 60+ covered</option>
          </select>
        </div>
      </div>
      {t && (
        <>
          <div className="space-y-3">
            {t.sections.map((s) => (
              <div key={s.section}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="font-semibold text-slate-800">{s.section === 'RENT' ? 'Rent' : s.section}{s.newSection ? <span className="font-normal text-slate-500"> (now Section {s.newSection})</span> : null} · <span className="font-normal text-slate-600">{s.name}</span></span>
                  <span className="tabular-nums text-slate-700">{formatINR(s.used)}{s.limit ? ` of ${formatINR(s.limit)}` : ''}</span>
                </div>
                {s.limit && <div className="mt-1 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-gradient-to-r from-primary-500 to-accent-500" style={{ width: `${Math.min(100, (s.used / s.limit) * 100)}%` }} /></div>}
                {s.items.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-1.5">
                    {s.items.map((i) => (
                      <li key={`${i.source}-${i.expenseId || i.id}`} className="flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                        {i.label} {formatINR(i.amount)}
                        <button onClick={() => (i.source === 'detected' ? exclude(i.expenseId) : removeItem(i.id))} aria-label={`Not a tax item: ${i.label}`} className="text-slate-400 hover:text-rose-600"><X size={12} /></button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <div className="rounded-2xl bg-primary-50/70 p-3 text-sm text-slate-700">
            <b>{formatINR(t.deductibleUnderOldRegime)}</b> can be deducted under the old regime. That could save roughly {formatINR(t.estimatedSaving.at20)} (20% slab) to {formatINR(t.estimatedSaving.at30)} (30% slab).
            {t.tips.length > 0 && <ul className="mt-2 list-disc pl-5 text-xs text-slate-600">{t.tips.map((x, i) => <li key={i}>{x}</li>)}</ul>}
          </div>
          <form onSubmit={add} className="flex flex-wrap items-end gap-2">
            <select aria-label="Section" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} className={input}>
              {t.sections.map((s) => <option key={s.section} value={s.section}>{s.section === 'RENT' ? 'Rent' : s.section}</option>)}
            </select>
            <input aria-label="What" placeholder="e.g. EPF from salary" value={form.label} maxLength={80} onChange={(e) => setForm({ ...form, label: e.target.value })} className={`${input} flex-1 min-w-[10rem]`} />
            <input aria-label="Amount" type="number" min="1" step="any" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${input} w-32`} />
            <button type="submit" disabled={!form.label.trim() || !(Number(form.amount) > 0)} className="premium-btn flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-50"><Plus size={15} /> Add</button>
          </form>
          <p className="flex items-start gap-1.5 text-xs text-slate-500"><Info size={13} className="mt-0.5 shrink-0" /> {t.note}</p>
        </>
      )}
    </section>
  );
}
