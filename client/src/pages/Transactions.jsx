import { useMemo, useState, lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Search, Pencil, Trash2, ArrowDownLeft, ArrowUpRight, Landmark, Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api.js';
import { useExpenses, useIncomes, useRefreshMoney } from '../lib/queries.js';
import { formatINR } from '../utils/currency.js';
import { categoryIcons, categoryColor } from '../utils/categories.js';
import { useTheme } from '../context/ThemeContext.jsx';
import EntryModal from '../components/entry/EntryModal.jsx';
import ExpenseForm from '../components/ExpenseForm.jsx';
import IncomeEntryForm from '../components/IncomeEntryForm.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import CountUp from '../components/anim/CountUp.jsx';
import ImportDialog from '../components/bank/ImportDialog.jsx';

const Expenses = lazy(() => import('./Expenses.jsx'));
const Income = lazy(() => import('./Income.jsx'));

const TABS = [['all', 'All'], ['expenses', 'Expenses'], ['income', 'Income']];
const TRANSFERS = ['savings', 'investments'];
const PLACEHOLDER = ['n/a', 'unknown', 'receipt ocr', 'voice entry'];
const sameMonth = (d) => { const x = new Date(d), n = new Date(); return x.getFullYear() === n.getFullYear() && x.getMonth() === n.getMonth(); };

const cleanTitle = (e) => {
  if (e.item_name && e.item_name.trim()) return e.item_name.trim();
  if (e.merchant && e.merchant.trim() && !PLACEHOLDER.includes(e.merchant.trim().toLowerCase())) return e.merchant.trim();
  const d = (e.description || '').replace(/^telegram:\s*/i, '').replace(/^(voice|receipt)[^:]*:\s*/i, '').replace(/^\d+(\.\d+)?\s+/, '').trim();
  return d ? d.charAt(0).toUpperCase() + d.slice(1) : (e.category_name || 'Expense');
};

const dayLabel = (iso) => {
  const d = new Date(iso); d.setHours(0, 0, 0, 0);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((t - d) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: d.getFullYear() === t.getFullYear() ? undefined : 'numeric' });
};

function Ledger() {
  const { theme } = useTheme();
  const expQ = useExpenses();
  const incQ = useIncomes({ all: true });
  const refresh = useRefreshMoney();
  const expenses = expQ.data || [];
  const incomes = incQ.data || [];
  const loading = expQ.isLoading || incQ.isLoading;
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(60);
  const [dialog, setDialog] = useState(null);       // { kind:'expense'|'income', item|null }
  const [toDelete, setToDelete] = useState(null);   // { kind, item }
  const [deleting, setDeleting] = useState(false);
  const load = refresh;

  const rows = useMemo(() => {
    const all = [
      ...expenses.map((e) => ({ kind: 'expense', id: `e${e.id}`, item: e, date: e.date, amount: parseFloat(e.amount), title: cleanTitle(e), sub: [e.category_name, e.payment_method && e.payment_method.toUpperCase()].filter(Boolean).join(' · '), cat: e.category_name })),
      ...incomes.map((i) => ({ kind: 'income', id: `i${i.id}`, item: i, date: i.date, amount: parseFloat(i.amount), title: i.source || 'Income', sub: i.is_salary ? 'Monthly salary' : 'Income', cat: null })),
    ].sort((a, b) => new Date(b.date) - new Date(a.date) || b.id.localeCompare(a.id));
    const q = query.trim().toLowerCase();
    return q ? all.filter((r) => `${r.title} ${r.sub} ${r.amount}`.toLowerCase().includes(q)) : all;
  }, [expenses, incomes, query]);

  const month = useMemo(() => {
    const inn = incomes.filter((i) => sameMonth(i.date)).reduce((s, i) => s + parseFloat(i.amount), 0);
    let out = 0, moved = 0;
    expenses.filter((e) => sameMonth(e.date)).forEach((e) => { const a = parseFloat(e.amount); TRANSFERS.includes((e.category_name || '').toLowerCase()) ? (moved += a) : (out += a); });
    return { inn, out, moved, left: inn - out - moved };
  }, [expenses, incomes]);

  const groups = useMemo(() => {
    const g = []; rows.slice(0, limit).forEach((r) => { const l = dayLabel(r.date); const last = g[g.length - 1]; last && last.label === l ? last.rows.push(r) : g.push({ label: l, rows: [r] }); });
    return g;
  }, [rows, limit]);

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api.delete(toDelete.kind === 'expense' ? `/expenses/${toDelete.item.id}` : `/incomes/${toDelete.item.id}`);
      toast.success(toDelete.kind === 'expense' ? 'Expense deleted' : 'Income deleted');
      setToDelete(null); load();
    } catch { toast.error('Could not delete that entry'); }
    finally { setDeleting(false); }
  };

  const done = () => { setDialog(null); load(); };
  const Tile = ({ label, value, tone }) => (
    <div className="glass-card px-4 py-3.5">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-xl sm:text-2xl font-extrabold tabular-nums ${tone}`}><CountUp value={value} /></div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        <Tile label="Money in" value={month.inn} tone="text-emerald-700" />
        <Tile label="Money out" value={month.out} tone="text-rose-600" />
        <Tile label="Left this month" value={month.left} tone={month.left < 0 ? 'text-rose-600' : 'text-slate-800'} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input type="search" aria-label="Search transactions" placeholder="Search by name, category or amount" className="input-premium pl-10" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button onClick={() => setDialog({ kind: 'income', item: null })} className="btn-secondary px-4 py-2.5 text-sm flex items-center gap-1.5"><Plus size={16} /> Income</button>
        <button onClick={() => setDialog({ kind: 'expense', item: null })} className="premium-btn px-4 py-2.5 text-sm flex items-center gap-1.5"><Plus size={16} /> Expense</button>
      </div>

      {loading ? <div className="text-center text-slate-500 py-12">Loading…</div>
        : rows.length === 0 ? <div className="glass-card text-center text-slate-500 py-12 text-sm">{query ? 'Nothing matches that search.' : 'No transactions yet. Add your first income or expense.'}</div>
          : (
            <div className="space-y-5">
              {groups.map((g) => (
                <section key={g.label} aria-label={g.label}>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2 px-1">{g.label}</h3>
                  <ul className="glass-card divide-y divide-slate-100 overflow-hidden">
                    <AnimatePresence initial>
                    {g.rows.map((r, idx) => (
                      <motion.li key={r.id} layout initial={{ opacity: 0, x: -14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 40 }}
                        transition={{ duration: 0.26, delay: Math.min(idx, 10) * 0.03 }} className="flex items-center gap-3 px-4 py-3">
                        <motion.span whileHover={{ scale: 1.15, rotate: -8 }} transition={{ type: 'spring', stiffness: 400, damping: 12 }} className="w-10 h-10 rounded-2xl flex items-center justify-center text-lg shrink-0" style={{ background: r.kind === 'income' ? 'rgb(15 159 143 / .14)' : `${categoryColor(r.cat, theme)}22` }} aria-hidden="true">
                          {r.kind === 'income' ? <ArrowDownLeft size={18} className="text-emerald-700" /> : (categoryIcons[r.cat] || <ArrowUpRight size={18} className="text-slate-500" />)}
                        </motion.span>
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold text-slate-800 truncate">{r.title}</div>
                          <div className="text-xs text-slate-500 truncate">{r.sub}</div>
                        </div>
                        <div className={`font-bold tabular-nums ${r.kind === 'income' ? 'text-emerald-700' : 'text-slate-800'}`}>{r.kind === 'income' ? '+' : '−'}{formatINR(r.amount)}</div>
                        <div className="flex gap-0.5">
                          {r.kind === 'expense' && (
                            <button onClick={async () => { try { await api.post(`/expenses/${r.item.id}/refund-expected`, { expected: !r.item.refund_expected_at }); toast.success(r.item.refund_expected_at ? 'Refund reminder removed' : 'We will remind you if the refund does not arrive'); refresh(); } catch { toast.error('Could not change it'); } }}
                              aria-label={r.item.refund_expected_at ? `Stop waiting for a refund: ${r.title}` : `Expecting a refund: ${r.title}`} title={r.item.refund_expected_at ? 'Waiting for a refund (tap to stop)' : 'Expecting a refund?'}
                              className={`p-2 rounded-lg hover:bg-slate-100 ${r.item.refund_expected_at ? 'text-amber-600' : 'text-slate-400 hover:text-amber-600'}`}><Undo2 size={16} /></button>
                          )}
                          <button onClick={() => setDialog({ kind: r.kind, item: r.item })} aria-label={`Edit ${r.title}`} className="p-2 rounded-lg text-slate-400 hover:text-primary-600 hover:bg-slate-100"><Pencil size={16} /></button>
                          <button onClick={() => setToDelete({ kind: r.kind, item: r.item })} aria-label={`Delete ${r.title}`} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-slate-100"><Trash2 size={16} /></button>
                        </div>
                      </motion.li>
                    ))}
                    </AnimatePresence>
                  </ul>
                </section>
              ))}
              {rows.length > limit && <button onClick={() => setLimit((l) => l + 60)} className="btn-secondary w-full py-2.5 text-sm">Show more ({rows.length - limit} older)</button>}
            </div>
          )}

      <EntryModal open={dialog?.kind === 'expense'} onClose={() => setDialog(null)} labelledBy="exp-title">
        <ExpenseForm editingExpense={dialog?.item || null} onAdded={done} onEditComplete={done} onClose={() => setDialog(null)} />
      </EntryModal>
      <EntryModal open={dialog?.kind === 'income'} onClose={() => setDialog(null)} labelledBy="inc-title">
        <IncomeEntryForm editing={dialog?.item || null} onDone={done} onClose={() => setDialog(null)} />
      </EntryModal>
      <ConfirmModal
        isOpen={!!toDelete}
        title={toDelete?.kind === 'income' ? 'Delete income entry' : 'Delete expense'}
        message={toDelete ? `Delete "${toDelete.kind === 'income' ? toDelete.item.source : cleanTitle(toDelete.item)}" of ${formatINR(parseFloat(toDelete.item.amount))}? Your budget numbers will update.` : ''}
        confirmText="Delete" cancelText="Cancel" confirmVariant="danger" loading={deleting}
        onConfirm={confirmDelete} onClose={() => !deleting && setToDelete(null)}
      />
    </div>
  );
}

export default function Transactions() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'all';
  const [importOpen, setImportOpen] = useState(params.get('import') === '1');
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="p-6 sm:p-8 max-w-6xl mx-auto space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Transactions</h1>
          <p className="text-slate-500 text-sm mt-1">Everything that came in and went out, in one place.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setImportOpen(true)} className="btn-secondary flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold"><Landmark size={16} /> Import from bank</button>
        <div className="inline-flex bg-slate-100 rounded-xl p-0.5" role="tablist" aria-label="Show">
          {TABS.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setParams(k === 'all' ? {} : { tab: k }, { replace: true })}
              className={`px-4 py-1.5 rounded-[10px] text-sm font-semibold transition-colors ${tab === k ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{label}</button>
          ))}
        </div>
        </div>
      </div>
      <ImportDialog isOpen={importOpen} onClose={() => setImportOpen(false)} />
      {tab === 'all' && <Ledger />}
      <Suspense fallback={<div className="text-center text-slate-500 py-12">Loading…</div>}>
        {tab === 'expenses' && <Expenses embedded />}
        {tab === 'income' && <Income embedded />}
      </Suspense>
    </motion.div>
  );
}
