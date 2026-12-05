import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { AlertTriangle, Check, Copy, PencilLine, PlusCircle, Loader2 } from 'lucide-react';
import api from '../../services/api.js';
import { useRefreshMoney } from '../../lib/queries.js';
import { formatINR } from '../../utils/currency.js';

// The result of comparing bank rows with FinanceAI: tick what to add / fix / delete, then apply once.
export default function ImportReview({ review, compact = false, onDone }) {
  const refresh = useRefreshMoney();
  const [pick, setPick] = useState(() => Object.fromEntries(review.missing.map((m) => [m.i, m.kind === 'income' || !!m.suggested])));
  const [cat, setCat] = useState(() => Object.fromEntries(review.missing.map((m) => [m.i, m.suggested?.categoryId ?? ''])));
  const [fix, setFix] = useState(() => Object.fromEntries(review.amountDiffers.filter((x) => x.entry.kind === 'expense').map((x) => [x.i, true])));
  const [remove, setRemove] = useState({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const cats = (review.categories || []);
  const c = review.counts;

  const chosen = useMemo(() => review.missing.filter((m) => pick[m.i]), [review, pick]);
  const needsCategory = chosen.filter((m) => m.kind === 'expense' && !cat[m.i]);
  const total = chosen.length + Object.values(fix).filter(Boolean).length + Object.values(remove).filter(Boolean).length;

  const apply = async () => {
    if (needsCategory.length) { toast.error('Pick a category for every ticked expense'); return; }
    setBusy(true);
    try {
      const { data } = await api.post('/import/apply', {
        token: review.token,
        add: chosen.map((m) => ({ i: m.i, categoryId: m.kind === 'expense' ? Number(cat[m.i]) : undefined })),
        fix: Object.entries(fix).filter(([, v]) => v).map(([i]) => Number(i)),
        remove: Object.entries(remove).filter(([, v]) => v).map(([id]) => Number(id)),
      });
      setResult(data);
      await refresh();
      toast.success(`Added ${data.added}, fixed ${data.fixed}, removed ${data.removed}`);
      onDone?.(data);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Could not apply. Please try again.');
    } finally { setBusy(false); }
  };

  if (result) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
        <div className="flex items-center gap-2 font-semibold"><Check size={16} /> Done</div>
        <p className="mt-1">Added {result.added}, fixed {result.fixed}, removed {result.removed}.{result.skipped.length ? ` ${result.skipped.length} skipped.` : ''}</p>
      </div>
    );
  }

  return (
    <div className={`rounded-2xl border border-slate-200 bg-white ${compact ? 'p-3' : 'p-4 sm:p-5'} space-y-4`}>
      <div>
        <div className="text-sm font-bold text-slate-800">Bank check{review.period ? ` · ${review.period.from} to ${review.period.to}` : ''}</div>
        <p className="text-xs text-slate-500 mt-0.5">Read {c.rows} transaction(s) · {c.matched} already in FinanceAI{review.unreadable ? ` · ${review.unreadable} line(s) could not be read` : ''}</p>
      </div>

      {c.missing === 0 && c.amountDiffers === 0 && c.duplicates === 0 && (
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><Check size={16} /> Everything matches. Nothing is missing.</div>
      )}

      {review.missing.length > 0 && (
        <section aria-label="Missing from FinanceAI">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><PlusCircle size={15} className="text-primary-600" /> In your bank, not in FinanceAI ({review.missing.length})</h4>
          <ul className="mt-2 divide-y divide-slate-100">
            {review.missing.map((m) => (
              <li key={m.i} className="flex flex-wrap items-center gap-2 py-2">
                <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={!!pick[m.i]} onChange={(e) => setPick((p) => ({ ...p, [m.i]: e.target.checked }))} aria-label={`Add ${m.merchant || m.description}`} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-800">{m.merchant || m.description}</div>
                  <div className="text-xs text-slate-500">{m.date}{m.suggested?.why ? ` · ${m.suggested.why}` : ''}</div>
                  {m.check && <div className="mt-0.5 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={12} /> {m.check}</div>}
                </div>
                <span className={`text-sm font-bold tabular-nums ${m.kind === 'income' ? 'text-emerald-700' : 'text-slate-800'}`}>{m.kind === 'income' ? '+' : '−'}{formatINR(m.amount)}</span>
                {m.kind === 'income'
                  ? <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700">Income</span>
                  : (
                    <select value={cat[m.i]} onChange={(e) => setCat((p) => ({ ...p, [m.i]: e.target.value }))} aria-label="Category"
                      className={`rounded-lg border px-2 py-1 text-xs ${pick[m.i] && !cat[m.i] ? 'border-rose-300' : 'border-slate-200'} bg-white text-slate-700`}>
                      <option value="">Category…</option>
                      {cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>)}
              </li>
            ))}
          </ul>
        </section>
      )}

      {review.amountDiffers.length > 0 && (
        <section aria-label="Amount differs">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><PencilLine size={15} className="text-amber-600" /> Amount is different ({review.amountDiffers.length})</h4>
          <ul className="mt-2 divide-y divide-slate-100">
            {review.amountDiffers.map((x) => (
              <li key={x.i} className="flex items-center gap-2 py-2 text-sm">
                {x.entry.kind === 'expense' && <input type="checkbox" className="h-4 w-4 accent-primary-600" checked={!!fix[x.i]} onChange={(e) => setFix((p) => ({ ...p, [x.i]: e.target.checked }))} aria-label="Use the bank amount" />}
                <span className="min-w-0 flex-1 truncate text-slate-700">{x.entry.name} · {x.date}</span>
                <span className="tabular-nums text-slate-500 line-through">{formatINR(x.entry.amount)}</span>
                <span className="tabular-nums font-bold text-slate-800">{formatINR(x.bankAmount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-slate-500">Ticked rows are changed to the bank amount.</p>
        </section>
      )}

      {review.duplicates.length > 0 && (
        <section aria-label="Possible duplicates">
          <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800"><Copy size={15} className="text-rose-600" /> Maybe saved twice ({review.duplicates.length})</h4>
          <ul className="mt-2 divide-y divide-slate-100">
            {review.duplicates.map((d) => (
              <li key={d.id} className="flex items-center gap-2 py-2 text-sm">
                {d.kind === 'expense' && <input type="checkbox" className="h-4 w-4 accent-rose-600" checked={!!remove[d.id]} onChange={(e) => setRemove((p) => ({ ...p, [d.id]: e.target.checked }))} aria-label="Delete this copy" />}
                <span className="min-w-0 flex-1 truncate text-slate-700">{d.name} · {d.date} · saved {d.timesSaved}×, bank shows {d.timesInBank}×</span>
                <span className="tabular-nums font-bold text-slate-800">{formatINR(d.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-slate-500">Tick a copy to delete it. Nothing is deleted unless you tick it.</p>
        </section>
      )}

      {total > 0 && (
        <button onClick={apply} disabled={busy} className="premium-btn flex w-full items-center justify-center gap-2 px-4 py-2.5 text-sm disabled:opacity-60">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Apply {total} change{total > 1 ? 's' : ''}
        </button>
      )}
    </div>
  );
}
