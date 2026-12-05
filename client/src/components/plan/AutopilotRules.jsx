import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Bot, Trash2, Pause, Play, Plus } from 'lucide-react';
import api from '../../services/api.js';
import { useCategories } from '../../lib/queries.js';

// Autopilot: rules you approve once. They only move money into your own goals, or warn you. Pause or delete any time.
export default function AutopilotRules({ goals = [] }) {
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: ['autopilot', 'rules'], queryFn: () => api.get('/autopilot/rules').then((r) => r.data) });
  const activity = useQuery({ queryKey: ['autopilot', 'activity'], queryFn: () => api.get('/autopilot/activity').then((r) => r.data) });
  const cats = (useCategories().data || []).filter((c) => !/^(savings|investments)$/i.test(c.name));
  const [type, setType] = useState('salary_save');
  const [percent, setPercent] = useState('10');
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ['autopilot'] });

  const create = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const params = type === 'salary_save' ? { percent: Number(percent), goalId: Number(target || goals[0]?.id) } : { percent: Number(percent), categoryId: Number(target || cats[0]?.id) };
      const { data } = await api.post('/autopilot/rules', { type, params });
      toast.success(`Autopilot on: ${data.summary}`); refresh();
    } catch (err) { toast.error(err.response?.data?.error || 'Could not save the rule'); } finally { setBusy(false); }
  };
  const toggle = async (r) => { await api.patch(`/autopilot/rules/${r.id}`, { enabled: !r.enabled }).catch(() => toast.error('Could not change it')); refresh(); };
  const remove = async (r) => { await api.delete(`/autopilot/rules/${r.id}`).catch(() => toast.error('Could not delete it')); refresh(); };
  const input = 'rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800';

  return (
    <section className="glass-card p-5 sm:p-6 space-y-4" aria-label="Autopilot">
      <div className="flex items-center gap-2"><Bot size={18} className="text-primary-600" /><h3 className="text-lg font-bold text-slate-800">Autopilot</h3></div>
      <p className="text-sm text-slate-500">Rules you approve once. They only move money into your own goals or warn you, and you can pause them any time.</p>

      <form onSubmit={create} className="flex flex-wrap items-end gap-2">
        <select aria-label="Rule type" value={type} onChange={(e) => { setType(e.target.value); setTarget(''); setPercent(e.target.value === 'salary_save' ? '10' : '80'); }} className={input}>
          <option value="salary_save">On every salary, save</option>
          <option value="budget_alert">Warn me when a budget reaches</option>
        </select>
        <label className="flex items-center gap-1 text-sm text-slate-600"><input aria-label="Percent" type="number" min={type === 'salary_save' ? 1 : 50} max={type === 'salary_save' ? 50 : 100} value={percent} onChange={(e) => setPercent(e.target.value)} className={`${input} w-20`} />%</label>
        <span className="text-sm text-slate-600">{type === 'salary_save' ? 'into' : 'of'}</span>
        {type === 'salary_save'
          ? <select aria-label="Goal" value={target} onChange={(e) => setTarget(e.target.value)} className={input}>{goals.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          : <select aria-label="Category" value={target} onChange={(e) => setTarget(e.target.value)} className={input}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        <button type="submit" disabled={busy || (type === 'salary_save' && !goals.length)} className="premium-btn flex items-center gap-1.5 px-4 py-2 text-sm disabled:opacity-50"><Plus size={15} /> Turn on</button>
        {type === 'salary_save' && !goals.length && <span className="text-xs text-slate-500">Create a goal first.</span>}
      </form>

      <ul className="divide-y divide-slate-100">
        {(rules.data || []).map((r) => (
          <li key={r.id} className="flex items-center gap-2 py-2.5">
            <span className={`h-2 w-2 rounded-full ${r.enabled ? 'bg-emerald-500' : 'bg-slate-300'}`} aria-hidden="true" />
            <span className={`flex-1 text-sm ${r.enabled ? 'text-slate-800' : 'text-slate-400 line-through'}`}>{r.summary}</span>
            <button onClick={() => toggle(r)} aria-label={r.enabled ? `Pause: ${r.summary}` : `Resume: ${r.summary}`} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100">{r.enabled ? <Pause size={15} /> : <Play size={15} />}</button>
            <button onClick={() => remove(r)} aria-label={`Delete: ${r.summary}`} className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-slate-100"><Trash2 size={15} /></button>
          </li>
        ))}
        {rules.data?.length === 0 && <li className="py-2 text-sm text-slate-500">No rules yet.</li>}
      </ul>

      {activity.data?.length > 0 && (
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">What Autopilot did</div>
          <ul className="mt-1 space-y-1">
            {activity.data.slice(0, 6).map((a, i) => <li key={i} className="text-xs text-slate-600">{new Date(a.at).toLocaleDateString('en-IN')} · {a.message}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}
