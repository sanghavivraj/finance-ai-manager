// One card per category: limit, spent, pace. Click (or press Enter) to change a limit.
import React from 'react';
import { motion } from 'framer-motion';
import { Edit3, Sliders, Sparkles } from 'lucide-react';
import { formatINR } from '../../utils/currency.js';
import { categoryIcons } from '../../utils/categories.js';

export default function GuardrailGrid({ budgets, openEditCategory, openRecalibrateModal, pacingMetrics }) {
  return (
    <>
      {/* 3. Interactive Category Guardrails Matrix */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700 uppercase tracking-wider">
            <Sliders size={14} className="text-primary-600" />
            <span>Category Spending Channels (Click to customize)</span>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            {budgets.length} Active Guardrails
          </span>
        </div>

        {budgets.length === 0 ? (
          <div className="glass-card p-12 text-center text-slate-500 rounded-3xl">
            <div className="text-4xl mb-3">📊</div>
            <p className="font-bold text-slate-700 text-base">No Guardrails Active for this Month</p>
            <p className="text-xs text-slate-400 mt-1">
              Click "Recalibrate" to establish automated spending limits!
            </p>
            <button
              onClick={openRecalibrateModal}
              className="mt-4 premium-btn px-5 py-2 text-xs inline-flex items-center gap-2"
            >
              <Sparkles size={14} /> Set Up Monthly Limit
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {budgets.map((b, i) => {
              const catName = (b.category_name || '').trim();
              const isSavingsOrInvestment = ['savings', 'investments'].includes(catName.toLowerCase());
              const spent = parseFloat(b.spent || 0);
              const limit = parseFloat(b.amount || 0);
              const remaining = limit - spent;
              const usagePercent = limit > 0 ? (spent / limit) * 100 : 0;
              const catSafeDaily = pacingMetrics.daysRemaining > 0 ? Math.max(0, remaining / pacingMetrics.daysRemaining) : 0;
              
              // Non-savings: overspent is bad (rose). Savings: saved more is AWESOME (emerald).
              const isOver = !isSavingsOrInvestment && spent > limit;
              const isSavingsMet = isSavingsOrInvestment && spent >= limit;
              const isElevated = !isSavingsOrInvestment && usagePercent > pacingMetrics.monthProgressPercent + 15;
              const icon = categoryIcons[b.category_name] || b.icon || '📦';

              return (
                <motion.div
                  key={b.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  onClick={() => openEditCategory(b)}
                  role="button"
                  tabIndex={0}
                  aria-label={`${catName}: ${formatINR(spent)} of ${formatINR(limit)}. Edit limit`}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditCategory(b); } }}
                  className={`glass-card p-4 sm:p-5 rounded-2xl border shadow-xs hover:shadow-md cursor-pointer transition-all flex flex-col justify-between group bg-white relative overflow-hidden ${
                    isSavingsMet 
                      ? 'border-emerald-300 hover:border-emerald-500 bg-gradient-to-b from-white to-emerald-50/20' 
                      : isOver 
                      ? 'border-rose-200/80 hover:border-rose-400' 
                      : 'border-slate-200/70 hover:border-primary-400'
                  }`}
                >
                  <div>
                    {/* Header: Icon + Category + Edit Trigger */}
                    <div className="flex items-center justify-between mb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-base shrink-0 border group-hover:scale-105 transition ${
                          isSavingsOrInvestment ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-slate-100 border-slate-200/60'
                        }`}>
                          {icon}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-bold text-slate-800 text-sm truncate group-hover:text-primary-600 transition">
                              {b.category_name}
                            </h4>
                            {isSavingsOrInvestment && (
                              <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Asset
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 font-medium">
                            {isSavingsOrInvestment ? 'Wealth Goal Target' : b.is_ai_generated ? 'AI Guardrail' : 'Custom Ceiling'}
                          </div>
                        </div>
                      </div>

                      <div className="p-1.5 rounded-lg text-slate-400 group-hover:text-primary-600 group-hover:bg-primary-50 transition">
                        <Edit3 size={14} />
                      </div>
                    </div>

                    {/* Spend & Limit Row */}
                    <div className="flex items-baseline justify-between mb-1.5">
                      <div className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
                        {formatINR(spent)}
                        <span className="text-xs font-normal text-slate-400 ml-1.5">
                          / {formatINR(limit)}
                        </span>
                      </div>

                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                        isSavingsMet
                          ? 'bg-emerald-100 text-emerald-800'
                          : isOver
                          ? 'bg-rose-50 text-rose-700'
                          : isElevated
                          ? 'bg-amber-50 text-amber-700'
                          : isSavingsOrInvestment
                          ? 'bg-teal-50 text-teal-700'
                          : 'bg-emerald-50 text-emerald-700'
                      }`}>
                        {isSavingsMet ? `${usagePercent.toFixed(0)}% Saved! 🎯` : `${usagePercent.toFixed(0)}%`}
                      </span>
                    </div>

                    {/* Progress Meter */}
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden mb-2">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, usagePercent)}%` }}
                        transition={{ duration: 0.8 }}
                        className={`h-full rounded-full ${
                          isSavingsOrInvestment
                            ? 'bg-gradient-to-r from-teal-400 to-emerald-500'
                            : isOver
                            ? 'bg-rose-500'
                            : isElevated
                            ? 'bg-gradient-to-r from-amber-400 to-rose-400'
                            : 'bg-gradient-to-r from-teal-400 to-emerald-500'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Footer Row: Buffer & Velocity */}
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                    <span className={`font-semibold ${
                      isSavingsMet 
                        ? 'text-emerald-700' 
                        : isOver 
                        ? 'text-rose-600' 
                        : 'text-slate-500'
                    }`}>
                      {isSavingsOrInvestment
                        ? spent >= limit
                          ? `+${formatINR(spent - limit)} Extra Saved! 🌟`
                          : `${formatINR(remaining)} to target`
                        : isOver
                        ? `Over by ${formatINR(Math.abs(remaining))}`
                        : `${formatINR(remaining)} left`}
                    </span>
                    <span className="text-slate-400 font-medium">
                      {isSavingsOrInvestment ? (
                        <span className="text-emerald-700 font-semibold">{spent >= limit ? 'Target Exceeded 🚀' : 'Building Wealth'}</span>
                      ) : (
                        <>Safe: <strong className="text-slate-700 font-semibold">{formatINR(catSafeDaily)}/d</strong></>
                      )}
                    </span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
