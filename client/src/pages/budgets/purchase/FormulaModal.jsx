import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calculator, X } from 'lucide-react';

// Explains how the purchase safety score is worked out.
export default function FormulaModal({ open, onClose }) {
  return (
    <>
      {/* 📐 FORMULA INFO & TRANSPARENCY MODAL */}
      <AnimatePresence>
        {open && (
          <div
            className="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => onClose()}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-200 relative space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2 text-indigo-600 font-bold text-sm">
                  <Calculator size={18} />
                  <span>Purchase Safety Formula</span>
                </div>
                <button
                  type="button"
                  onClick={() => onClose()}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition"
                  title="Close Formula"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-900 text-cyan-300 font-mono text-xs border border-indigo-500/30 text-center shadow-inner">
                <code>Score = 16 + ((Safe Extra Cash - Monthly Cost) / Safe Extra Cash) × 82</code>
              </div>

              <div className="space-y-2.5 text-xs text-slate-600">
                <div className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-600 font-bold flex items-center justify-center shrink-0 text-[11px]">1</span>
                  <div>
                    <strong className="text-slate-900">Monthly Cost Allocation: </strong>
                    Purchase price divided by your chosen timeline (e.g. ₹20,000 / 2.5 mos = ₹8,000/mo). Immediate = 100% upfront.
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-600 font-bold flex items-center justify-center shrink-0 text-[11px]">2</span>
                  <div>
                    <strong className="text-slate-900">Safe Extra Cash (Zero-Guilt Pool): </strong>
                    Safe discretionary cash remaining after fully securing essential bills, rent, and savings vault.
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="w-5 h-5 rounded-full bg-indigo-50 text-indigo-600 font-bold flex items-center justify-center shrink-0 text-[11px]">3</span>
                  <div>
                    <strong className="text-slate-900">Overextension Protection: </strong>
                    If the monthly cost exceeds your available safe cash, the score is strictly clamped between <strong>1 and 15</strong> (Critical Hazard) to protect against debt.
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                <div className="p-2 rounded-xl bg-emerald-50 text-emerald-800 font-medium">
                  🟢 <strong>70–100</strong>: Guilt-Free (Healthy buffer)
                </div>
                <div className="p-2 rounded-xl bg-teal-50 text-teal-800 font-medium">
                  🔵 <strong>40–69</strong>: Balanced Spend
                </div>
                <div className="p-2 rounded-xl bg-amber-50 text-amber-800 font-medium">
                  🟠 <strong>16–39</strong>: Tight Margin
                </div>
                <div className="p-2 rounded-xl bg-rose-50 text-rose-800 font-medium">
                  🔴 <strong>1–15</strong>: Severe Hazard
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
