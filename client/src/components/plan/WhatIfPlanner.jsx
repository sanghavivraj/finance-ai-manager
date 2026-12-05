import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { LineChart as ChartIcon, Loader2 } from 'lucide-react';
import api from '../../services/api.js';
import ForecastChart from './ForecastChart.jsx';

const nextMonths = () => Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i + 1); return { key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleString('en-IN', { month: 'short', year: 'numeric' }) }; });

// "What if": save more each month, reach a goal, or buy something in a chosen month. Numbers come from the server.
export default function WhatIfPlanner({ goals = [] }) {
  const months = nextMonths();
  const [form, setForm] = useState({ monthly: '5000', goal: goals[0]?.name || '', target: '', purchase: '', purchaseMonth: months[2].key });
  const [query, setQuery] = useState(null);
  // goals load after the first render: pick the first goal once they arrive
  useEffect(() => { if (goals.length && !form.goal && !form.target) setForm((f) => ({ ...f, goal: goals[0].name })); }, [goals.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = useQuery({ queryKey: ['ai', 'forecast', query], enabled: !!query, queryFn: () => api.get('/ai/forecast', { params: query }).then((r) => r.data) });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const run = (e) => {
    e.preventDefault();
    const p = {};
    if (Number(form.monthly) > 0) p.monthly = Number(form.monthly);
    if (form.goal) p.goal = form.goal; else if (Number(form.target) > 0) p.target = Number(form.target);
    if (Number(form.purchase) > 0) { p.purchase = Number(form.purchase); p.purchaseMonth = form.purchaseMonth; }
    setQuery(p);
  };
  const d = q.data;
  const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500/40';
  return (
    <section className="glass-card p-5 sm:p-6 space-y-4" aria-label="What-if planner">
      <div className="flex items-center gap-2"><ChartIcon size={18} className="text-primary-600" /><h3 className="text-lg font-bold text-slate-800">What-if planner</h3></div>
      <p className="text-sm text-slate-500">See the next 12 months based on your last 6 months. Nothing is changed.</p>
      <form onSubmit={run} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
        <label className="text-xs font-semibold text-slate-600">Save extra each month (₹)<input type="number" min="0" step="any" value={form.monthly} onChange={set('monthly')} className={input} /></label>
        <label className="text-xs font-semibold text-slate-600">For goal
          <select value={form.goal} onChange={set('goal')} className={input}><option value="">No goal (use a target)</option>{goals.map((g) => <option key={g.id} value={g.name}>{g.name}</option>)}</select>
        </label>
        {!form.goal && <label className="text-xs font-semibold text-slate-600">Target (₹)<input type="number" min="0" step="any" value={form.target} onChange={set('target')} placeholder="100000" className={input} /></label>}
        <label className="text-xs font-semibold text-slate-600">Planned purchase (₹)<input type="number" min="0" step="any" value={form.purchase} onChange={set('purchase')} placeholder="40000" className={input} /></label>
        <label className="text-xs font-semibold text-slate-600">In month
          <select value={form.purchaseMonth} onChange={set('purchaseMonth')} className={input}>{months.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}</select>
        </label>
        <button type="submit" className="premium-btn px-4 py-2 text-sm">Show forecast</button>
      </form>
      {q.isFetching && <div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={15} className="animate-spin" /> Calculating…</div>}
      {q.isError && <div className="text-sm text-rose-600">{q.error.response?.data?.error || 'Could not make a forecast.'}</div>}
      {d && !q.isFetching && (
        <div className="space-y-3">
          <ForecastChart series={d.series} hasPurchase={!!d.purchase} hasGoal={d.extraMonthly > 0} />
          <p className="text-sm leading-relaxed text-slate-700">{d.explanation}</p>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">Usual income ₹{Math.round(d.averages.income).toLocaleString('en-IN')}/month</span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">Usual spending ₹{Math.round(d.averages.living).toLocaleString('en-IN')}/month</span>
            {d.reachWithPlan && <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">Goal reached: {d.reachWithPlan}</span>}
            {d.purchase && d.purchase.inRange && <span className={`rounded-full px-3 py-1 font-semibold ${d.purchase.affordable ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>Purchase: {d.purchase.affordable ? 'affordable' : 'too early'}</span>}
          </div>
        </div>
      )}
    </section>
  );
}
