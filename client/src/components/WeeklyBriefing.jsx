import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { CalendarCheck, Check, Loader2, Sparkles } from 'lucide-react';
import api from '../services/api.js';
import { useRefreshMoney } from '../lib/queries.js';

const DOT = { good: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-rose-500', info: 'bg-slate-400' };

// "Your week": what changed, what needs attention, and up to 3 suggestions you can approve with one tap.
export default function WeeklyBriefing() {
  const refresh = useRefreshMoney();
  const q = useQuery({ queryKey: ['ai', 'briefing'], queryFn: () => api.get('/ai/briefing').then((r) => r.data), staleTime: 5 * 60 * 1000, retry: 1 });
  const [state, setState] = useState({});      // proposal token -> working | done

  if (q.isLoading) return <div className="h-28 rounded-2xl bg-slate-100 animate-pulse" aria-label="Loading your weekly briefing" />;
  if (q.isError || !q.data) return null;
  const b = q.data;

  const approve = async (s) => {
    setState((p) => ({ ...p, [s.token]: 'working' }));
    try {
      await api.post('/ai/actions/confirm', { proposal: s.token });
      setState((p) => ({ ...p, [s.token]: 'done' }));
      toast.success('Done');
      refresh();
    } catch (err) {
      setState((p) => ({ ...p, [s.token]: undefined }));
      toast.error(err.response?.data?.error || 'Could not apply that. Please try again.');
    }
  };

  return (
    <div className="rounded-2xl border border-primary-100 bg-gradient-to-br from-primary-50/70 to-accent-50/60 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 text-base font-bold text-slate-800"><CalendarCheck size={18} className="text-primary-600" /> Your week</h4>
        <span className="text-xs text-slate-500">{b.period.from} – {b.period.to}</span>
      </div>
      <p className="text-sm leading-relaxed text-slate-700">{b.summary}{b.aiWritten && <Sparkles size={12} className="ml-1 inline text-primary-500" aria-label="Written by AI from your numbers" />}</p>
      <ul className="space-y-1.5">
        {b.highlights.map((h, i) => (
          <li key={i} className="flex items-start gap-2 text-sm text-slate-700"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${DOT[h.kind] || DOT.info}`} />{h.text}</li>
        ))}
      </ul>
      {b.suggestions.length > 0 && (
        <div className="space-y-2 pt-1">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Suggestions</div>
          {b.suggestions.map((s) => (
            <div key={s.token} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-800">{s.summary}</div>
                <div className="text-xs text-slate-500">{s.why}</div>
              </div>
              {state[s.token] === 'done'
                ? <span className="flex items-center gap-1 text-sm font-semibold text-emerald-700"><Check size={15} /> Done</span>
                : <button onClick={() => approve(s)} disabled={state[s.token] === 'working'} className="premium-btn flex items-center gap-1.5 px-3 py-1.5 text-sm disabled:opacity-60">
                    {state[s.token] === 'working' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Approve
                  </button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
