import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { X, Landmark, FileText, MessageSquareText, Upload, Loader2, ShieldCheck } from 'lucide-react';
import api from '../../services/api.js';
import ImportReview from './ImportReview.jsx';

const TABS = [['photo', 'Passbook photo / PDF', Landmark], ['csv', 'Bank CSV', FileText], ['sms', 'Paste SMS', MessageSquareText]];

export const readFile = (file, asText) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(asText ? r.result : String(r.result).split(',')[1]);
  r.onerror = () => reject(new Error('Could not read that file'));
  if (asText) r.readAsText(file); else r.readAsDataURL(file);
});

/** Send a chosen file to the server and get the bank review back. */
export async function uploadStatement(file) {
  const isCsv = /\.csv$/i.test(file.name) || file.type === 'text/csv';
  if (!isCsv && !['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'].includes(file.type)) throw new Error('Please choose a JPG, PNG, WebP, PDF or CSV file.');
  if (file.size > 6 * 1024 * 1024) throw new Error('That file is too large. Please use one under 6 MB.');
  const body = isCsv ? { text: await readFile(file, true) } : { fileBase64: await readFile(file, false), mimeType: file.type };
  return (await api.post('/import/statement', body)).data;
}

export default function ImportDialog({ isOpen, onClose }) {
  const [tab, setTab] = useState('photo');
  const [sms, setSms] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [review, setReview] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => { if (!isOpen) { setReview(null); setError(''); setSms(''); } }, [isOpen]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);
  if (!isOpen) return null;

  const run = async (fn) => {
    setBusy(true); setError(''); setReview(null);
    try { setReview(await fn()); } catch (err) { setError(err.response?.data?.error || err.message || 'Something went wrong.'); } finally { setBusy(false); }
  };
  const onFile = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(() => uploadStatement(f)); };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4 bg-slate-950/50 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <motion.div role="dialog" aria-modal="true" aria-label="Import from bank" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }}
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Import from bank</h2>
            <p className="text-sm text-slate-500">Find expenses and income you forgot to add, things saved twice, and amounts that differ.</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-xl text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
          {TABS.map(([k, label, Icon]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setReview(null); setError(''); }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold ${tab === k ? 'bg-primary-600 text-white shadow' : 'text-slate-600 hover:bg-white'}`}>
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        {tab !== 'sms' ? (
          <div className="rounded-2xl border-2 border-dashed border-slate-200 p-6 text-center">
            <input ref={fileRef} type="file" hidden accept={tab === 'csv' ? '.csv,text/csv' : 'image/*,application/pdf'} onChange={onFile} />
            <Upload className="mx-auto text-primary-600" />
            <p className="mt-2 text-sm text-slate-700">{tab === 'csv' ? 'Download the statement as CSV from your bank website or app, then choose it here.' : 'Take a straight, clear photo of your passbook page, or choose a statement PDF.'}</p>
            <button onClick={() => fileRef.current?.click()} disabled={busy} className="premium-btn mt-3 px-5 py-2 text-sm disabled:opacity-60">{busy ? 'Reading…' : 'Choose file'}</button>
          </div>
        ) : (
          <div className="space-y-2">
            <label htmlFor="sms-text" className="text-sm font-semibold text-slate-700">Paste bank or UPI messages (one or many)</label>
            <textarea id="sms-text" rows={6} value={sms} onChange={(e) => setSms(e.target.value)} maxLength={200000}
              placeholder={'Rs.450.00 debited from A/c XX1234 on 03-12-26 to VPA swiggy@ybl…\n\nINR 1,200.00 spent on HDFC Bank Card XX5678 at UBER…'}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500/40" />
            <button onClick={() => run(async () => (await api.post('/import/sms', { text: sms })).data)} disabled={busy || !sms.trim()} className="premium-btn px-5 py-2 text-sm disabled:opacity-60">Check messages</button>
          </div>
        )}

        {busy && <div className="flex items-center gap-2 text-sm text-slate-600"><Loader2 size={16} className="animate-spin text-primary-600" /> Reading and comparing with your FinanceAI entries… (a photo or PDF takes about 15 seconds)</div>}
        {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {review && <ImportReview review={review} />}

        <p className="flex items-start gap-1.5 text-xs text-slate-500"><ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-600" />
          Your file is read once and not saved. Account and reference numbers are hidden. Photos and PDFs are read by Google&apos;s Gemini AI; CSV files and SMS are read on our server only. Nothing changes until you press Apply.</p>
      </motion.div>
    </div>
  );
}
