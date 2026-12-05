import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Droplets, TrendingUp, Copy, Undo2, X } from 'lucide-react';
import api from '../../services/api.js';
import { formatINR } from '../../utils/currency.js';

// Money leaks: subscriptions that got more expensive, the same charge twice, refunds that never came.
export default function MoneyLeaks() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['ai', 'leaks'], queryFn: () => api.get('/ai/leaks').then((r) => r.data), staleTime: 60_000 });
  if (q.isLoading || q.isError || !q.data) return null;
  const L = q.data, late = L.missingRefunds.filter((r) => r.late), waiting = L.missingRefunds.filter((r) => !r.late);
  const dismiss = async (key) => { try { await api.post('/ai/leaks/dismiss', { key }); qc.invalidateQueries({ queryKey: ['ai', 'leaks'] }); } catch { toast.error('Could not hide it'); } };
  const Row = ({ icon: Icon, tone, children, k }) => (
    <li className="flex items-start gap-2 py-2">
      <Icon size={15} className={`mt-0.5 shrink-0 ${tone}`} />
      <span className="flex-1 text-sm text-slate-700">{children}</span>
      {k && <button onClick={() => dismiss(k)} aria-label="Hide this" className="p-1 rounded text-slate-400 hover:text-slate-700"><X size={14} /></button>}
    </li>
  );
  const empty = !L.priceIncreases.length && !L.doubleCharges.length && !L.missingRefunds.length;
  return (
    <div className="space-y-2">
      <h4 className="flex items-center gap-2 text-base font-bold text-slate-800"><Droplets size={18} className="text-primary-600" /> Money leaks</h4>
      {empty ? <p className="text-sm text-slate-500">No leaks found: no price rises, double charges or missing refunds.</p> : (
        <ul className="divide-y divide-slate-100">
          {L.priceIncreases.map((p) => <Row key={p.key} k={p.key} icon={TrendingUp} tone="text-amber-600">{p.merchant} went up from {formatINR(p.from)} to {formatINR(p.to)}, about <b>{formatINR(p.extraPerYear)} more a year</b>.</Row>)}
          {L.doubleCharges.map((d) => <Row key={d.key} k={d.key} icon={Copy} tone="text-rose-600">{d.merchant} charged {formatINR(d.amount)} twice ({d.first.date} and {d.second.date}). Check both are right.</Row>)}
          {late.map((r) => <Row key={r.key} k={r.key} icon={Undo2} tone="text-rose-600">Refund of {formatINR(r.amount)} from {r.merchant} has not arrived after {r.waitingDays} days.</Row>)}
          {waiting.map((r) => <Row key={r.key} icon={Undo2} tone="text-slate-400">Waiting for a refund of {formatINR(r.amount)} from {r.merchant} ({r.waitingDays} day(s) so far).</Row>)}
        </ul>
      )}
      <p className="text-xs text-slate-500">Waiting for a refund? Tap ↩ next to the expense in Transactions and we will remind you if it does not come.</p>
    </div>
  );
}
