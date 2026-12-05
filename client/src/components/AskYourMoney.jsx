import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import toast from 'react-hot-toast';
import api from '../services/api.js';
import { useRefreshMoney } from '../lib/queries.js';
import { Send, X, Sparkles, User, ArrowRight, Loader2, ShieldCheck, AlertTriangle, Check, Info, Paperclip, Search, Mic } from 'lucide-react';
import ImportReview from './bank/ImportReview.jsx';
import ForecastChart from './plan/ForecastChart.jsx';
import VoiceCall from './VoiceCall.jsx';
import { uploadStatement } from './bank/ImportDialog.jsx';
import { formatINR } from '../utils/currency.js';

const SUGGESTED_PROMPTS = [
  'Where did I spend the most this month?',
  'How much did I spend on Swiggy on weekends?',
  'Can I afford a ₹40,000 phone?',
  'If I save ₹5,000 a month, when do I reach my goal?',
];
// A pasted bank/UPI message (one or many): compare it with FinanceAI instead of asking a question
const looksLikeSms = (t) => /(?:rs\.?|inr|₹)\s*[\d,]+/i.test(t) && /\b(debited|credited|spent|received|sent|withdrawn|a\/c|acct)\b/i.test(t);
const HISTORY_TURNS = 6;

const fmt = (v) => (typeof v === 'number' ? (Math.abs(v) >= 1000 || v % 1 === 0 ? formatINR(v) : String(v)) : String(v));

// A proposed change from the assistant. Nothing happens until the user taps Confirm.
function ProposalCard({ proposal, onConfirm, onCancel, state }) {
  return (
    <div className="mt-2 rounded-2xl border border-primary-200 bg-primary-50/60 p-3.5" role="group" aria-label="Proposed change">
      <div className="flex items-start gap-2 text-sm text-slate-800">
        <Sparkles size={16} className="mt-0.5 shrink-0 text-primary-600" />
        <div>
          <div className="font-semibold">Ready to make this change?</div>
          <div className="mt-0.5">{proposal.summary}</div>
        </div>
      </div>
      {state === 'done' ? (
        <div className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><Check size={16} /> Done. Your numbers are updated.</div>
      ) : state === 'cancelled' ? (
        <div className="mt-3 text-sm text-slate-500">Cancelled. Nothing was changed.</div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button onClick={onConfirm} disabled={state === 'working'} className="premium-btn px-4 py-2 text-sm flex items-center gap-1.5 disabled:opacity-60">
            {state === 'working' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Confirm
          </button>
          <button onClick={onCancel} disabled={state === 'working'} className="btn-secondary px-4 py-2 text-sm">Cancel</button>
        </div>
      )}
    </div>
  );
}

export default function AskYourMoney({ isOpen, onClose }) {
  const refresh = useRefreshMoney();
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([
    { sender: 'bot', text: "Hi! Ask me anything about your money: a merchant, a date range, weekends, a goal, or whether you can afford something. You can also paste bank SMS or attach a passbook photo 📎 and I will find what is missing. I only change things after you confirm." },
  ]);
  const [loading, setLoading] = useState(false);
  const [proposalState, setProposalState] = useState({});     // message index -> working | done | cancelled
  const endRef = useRef(null);
  const fileRef = useRef(null);
  const [voiceOpen, setVoiceOpen] = useState(false);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, loading]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const ask = async (e, customQuery = null) => {
    if (e) e.preventDefault();
    const q = (customQuery || question).trim();
    if (!q || loading) return;
    if (looksLikeSms(q)) {
      setMessages((prev) => [...prev, { sender: 'user', text: q.length > 300 ? `${q.slice(0, 300)}…` : q }]);
      setQuestion(''); setLoading(true);
      try {
        const { data } = await api.post('/import/sms', { text: q });
        const m = data.counts.missing;
        setMessages((prev) => [...prev, { sender: 'bot', text: m ? `I read ${data.counts.rows} bank transaction(s). ${m} ${m === 1 ? 'is' : 'are'} not in FinanceAI yet. Tick the ones to add.` : `I read ${data.counts.rows} bank transaction(s). All of them are already in FinanceAI.`, importReview: data }]);
      } catch (err) {
        setMessages((prev) => [...prev, { sender: 'bot', text: err.response?.data?.error || 'I could not read those messages.', error: true }]);
      } finally { setLoading(false); }
      return;
    }
    // the assistant remembers the last few turns, so "and last month?" works
    const history = messages.filter((_, i) => i > 0).slice(-HISTORY_TURNS).map((m) => ({ role: m.sender === 'user' ? 'user' : 'assistant', text: m.text.slice(0, 1500) }));
    setMessages((prev) => [...prev, { sender: 'user', text: q }]);
    setQuestion('');
    setLoading(true);
    try {
      const { data } = await api.post('/ai/ask-your-money', { question: q.slice(0, 500), history });
      setMessages((prev) => [...prev, { sender: 'bot', text: data.answer, sources: data.sources || [], verified: data.verified, proposal: data.proposal || null, toolsUsed: data.toolsUsed || [], importReview: data.importReview || null, chart: data.chart || null }]);
    } catch (err) {
      const msg = err.response?.status === 429 ? err.response.data.error : "Sorry, I couldn't answer that right now. Please try again in a moment.";
      setMessages((prev) => [...prev, { sender: 'bot', text: msg, error: true }]);
    } finally {
      setLoading(false);
    }
  };

  const attach = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file || loading) return;
    setMessages((prev) => [...prev, { sender: 'user', text: `📎 ${file.name}` }]);
    setLoading(true);
    try {
      const data = await uploadStatement(file);
      const m = data.counts.missing;
      setMessages((prev) => [...prev, { sender: 'bot', text: m ? `I read ${data.counts.rows} transaction(s) from your bank page. ${m} ${m === 1 ? 'is' : 'are'} not in FinanceAI yet.` : `I read ${data.counts.rows} transaction(s). Everything is already in FinanceAI.`, importReview: data }]);
    } catch (err) {
      setMessages((prev) => [...prev, { sender: 'bot', text: err.response?.data?.error || err.message || 'I could not read that file.', error: true }]);
    } finally { setLoading(false); }
  };

  const setState = (idx, s) => setProposalState((p) => ({ ...p, [idx]: s }));
  const confirm = async (idx, proposal) => {
    setState(idx, 'working');
    try {
      await api.post('/ai/actions/confirm', { proposal: proposal.token });
      setState(idx, 'done');
      refresh();                                          // every screen shows the new numbers
      toast.success('Change applied');
    } catch (err) {
      setState(idx, undefined);
      toast.error(err.response?.data?.error || 'Could not apply that change');
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/50 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div
        role="dialog" aria-modal="true" aria-label="Ask Your Money"
        initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
        className="glass-card w-full sm:max-w-xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 overflow-hidden bg-white"
      >
        <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-primary-50 to-accent-50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-primary-500 to-accent-600 flex items-center justify-center text-white shadow-md"><Sparkles size={20} /></div>
            <div>
              <h3 className="font-bold text-lg text-slate-800">Ask Your Money</h3>
              <p className="text-xs text-slate-500">Answers use numbers calculated from your own data</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setVoiceOpen(true)} aria-label="Start a voice call" title="Live voice call" className="flex items-center gap-1.5 rounded-xl border border-primary-200 bg-white px-3 py-1.5 text-sm font-semibold text-primary-700 hover:bg-primary-50"><Mic size={15} /> Talk</button>
            <button onClick={onClose} aria-label="Close" className="p-2 text-slate-500 hover:text-slate-800 rounded-xl hover:bg-slate-100 transition"><X size={20} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 min-h-[180px]" aria-live="polite">
          {messages.map((m, idx) => (
            <motion.div key={idx} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex gap-3 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
              {m.sender === 'bot' && <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-primary-500 to-accent-500 text-white flex items-center justify-center shrink-0 text-xs font-bold">AI</div>}
              <div className="max-w-[85%] min-w-0">
                <div className={`p-3.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${m.sender === 'user' ? 'bg-gradient-to-r from-primary-600 to-accent-600 text-white shadow-md' : m.error ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-800 border border-slate-200/60'}`}>
                  {m.text}
                </div>
                {m.sender === 'bot' && m.toolsUsed?.length > 0 && (
                  <div className="mt-1.5 flex items-start gap-1 text-[11px] text-slate-500"><Search size={12} className="mt-0.5 shrink-0" /> Looked at: {m.toolsUsed.map((t) => t.label).join(' · ')}</div>
                )}
                {m.sender === 'bot' && m.importReview && <div className="mt-2"><ImportReview review={m.importReview} compact /></div>}
                {m.sender === 'bot' && m.chart && <div className="mt-2 rounded-2xl border border-slate-200 bg-white p-2"><ForecastChart series={m.chart.series} hasPurchase={m.chart.hasPurchase} hasGoal={m.chart.hasGoal} height={200} /></div>}
                {m.sender === 'bot' && m.sources?.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5" aria-label="Based on">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Based on</span>
                    {m.sources.map((s, i) => (
                      <span key={i} className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">{s.label}: <b>{fmt(s.value)}</b></span>
                    ))}
                  </div>
                )}
                {m.sender === 'bot' && m.verified === true && m.sources?.length > 0 && (
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700"><ShieldCheck size={12} /> Figures checked against your data</div>
                )}
                {m.sender === 'bot' && m.verified === false && (
                  <div className="mt-1 flex items-start gap-1 text-[11px] text-amber-700"><AlertTriangle size={12} className="mt-0.5 shrink-0" /> Some figures here could not be checked against your data. Please double-check them.</div>
                )}
                {m.proposal && <ProposalCard proposal={m.proposal} state={proposalState[idx]} onConfirm={() => confirm(idx, m.proposal)} onCancel={() => setState(idx, 'cancelled')} />}
              </div>
              {m.sender === 'user' && <div className="w-8 h-8 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0"><User size={14} /></div>}
            </motion.div>
          ))}
          {loading && (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-primary-500 to-accent-500 text-white flex items-center justify-center shrink-0 text-xs font-bold">AI</div>
              <div className="p-3.5 rounded-2xl bg-slate-100 border border-slate-200 text-sm flex items-center gap-2 text-slate-600"><Loader2 size={16} className="animate-spin text-primary-600" /><span>Checking your numbers…</span></div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {messages.length <= 1 && (
          <div className="px-4 pb-2 flex flex-wrap gap-1.5">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button key={prompt} onClick={() => ask(null, prompt)} disabled={loading}
                className="text-xs bg-white hover:bg-primary-50 text-slate-700 hover:text-primary-700 px-3 py-1.5 rounded-xl border border-slate-200 hover:border-primary-300 transition text-left flex items-center gap-1.5">
                <span>{prompt}</span><ArrowRight size={11} className="text-slate-400" />
              </button>
            ))}
          </div>
        )}

        <div className="p-3 sm:p-4 border-t border-slate-200 bg-white">
          <form onSubmit={ask} className="flex items-center gap-2">
            <input ref={fileRef} type="file" hidden accept="image/*,application/pdf,.csv,text/csv" onChange={attach} />
            <button type="button" onClick={() => fileRef.current?.click()} disabled={loading} aria-label="Attach a passbook photo, statement PDF or CSV" title="Attach passbook / statement"
              className="p-3 rounded-2xl border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50"><Paperclip size={18} /></button>
            <label htmlFor="ask-input" className="sr-only">Your question</label>
            <input id="ask-input" type="text" maxLength={20000} autoFocus autoComplete="off" disabled={loading}
              placeholder="Ask in English, हिंदी or ગુજરાતી…" value={question} onChange={(e) => setQuestion(e.target.value)}
              className="flex-1 min-w-0 px-4 py-3 bg-slate-100/80 border border-slate-200 rounded-2xl text-slate-800 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary-500/40 focus:bg-white transition" />
            <button type="submit" aria-label="Send" disabled={loading || !question.trim()} className="p-3 rounded-2xl bg-gradient-to-r from-primary-600 to-accent-600 text-white hover:shadow-lg disabled:opacity-50 transition"><Send size={18} /></button>
          </form>
          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-snug text-slate-500">
            <Info size={12} className="mt-0.5 shrink-0" />
            To answer, FinanceAI sends your totals, goals and the results of the lookups it makes (for example matching expenses) to Google&apos;s Gemini AI. Bank SMS and CSV files are read on our server only. Your name, email and password are never sent.
          </p>
        </div>
      </motion.div>
      <VoiceCall isOpen={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </div>
  );
}
