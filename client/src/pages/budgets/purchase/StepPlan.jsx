import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, Info, Percent, ShieldCheck, Sparkles, Target } from 'lucide-react';
import { formatINR } from '../../../utils/currency.js';

export default function StepPlan({ w }) {
  const { close, dynamicMetrics, setShowFormulaModal, setShowFormulaTooltip, setTargetMonths, setWizardStep, showFormulaTooltip, simResult, simulating, targetMonths, wizardStep } = w;
  return (
    <>
              {wizardStep === 3 && !simulating && dynamicMetrics && simResult && (
                <motion.div
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-4"
                >
                  {/* Verdict & Safety Score Dial */}
                  <div className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    dynamicMetrics.severity === 'safe'
                      ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900'
                      : dynamicMetrics.severity === 'balanced'
                      ? 'bg-teal-50/80 border-teal-200 text-teal-900'
                      : dynamicMetrics.severity === 'warning'
                      ? 'bg-amber-50/80 border-amber-200 text-amber-900'
                      : 'bg-rose-50/80 border-rose-200 text-rose-900'
                  }`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 ${
                        dynamicMetrics.severity === 'safe'
                          ? 'bg-emerald-100 text-emerald-700'
                          : dynamicMetrics.severity === 'balanced'
                          ? 'bg-teal-100 text-teal-700'
                          : dynamicMetrics.severity === 'warning'
                          ? 'bg-amber-100 text-amber-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}>
                        {dynamicMetrics.severity === 'safe' ? '🟢' : dynamicMetrics.severity === 'balanced' ? '🔵' : dynamicMetrics.severity === 'warning' ? '🟠' : '🔴'}
                      </div>
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider opacity-80 flex items-center gap-2">
                          <span>Purchase Verdict</span>
                          <span className="px-2 py-0.5 rounded-md bg-black/10 text-[10px] font-extrabold">
                            {dynamicMetrics.statusBadge}
                          </span>
                        </div>
                        <div className="text-lg font-black">{dynamicMetrics.verdict}</div>
                      </div>
                    </div>

                    {/* Score Dial with Formula Info Trigger & Tooltip */}
                    <div className="flex items-center gap-3 self-end sm:self-auto relative">
                      <div className="text-right">
                        <div className="text-[10px] uppercase font-bold text-slate-500 flex items-center justify-end gap-1">
                          <span>Purchase Safety Score</span>
                          <div className="relative inline-block">
                            <button
                              type="button"
                              onClick={() => setShowFormulaModal(true)}
                              onMouseEnter={() => setShowFormulaTooltip(true)}
                              onMouseLeave={() => setShowFormulaTooltip(false)}
                              className="w-4 h-4 rounded-full bg-slate-200 hover:bg-indigo-100 text-slate-600 hover:text-indigo-600 flex items-center justify-center transition shadow-2xs"
                              title="Calculation formula & logic"
                            >
                              <Info size={11} />
                            </button>

                            {/* Transparent Tooltip Hover */}
                            <AnimatePresence>
                              {showFormulaTooltip && (
                                <motion.div
                                  initial={{ opacity: 0, y: 5, scale: 0.95 }}
                                  animate={{ opacity: 1, y: 0, scale: 1 }}
                                  exit={{ opacity: 0, y: 5, scale: 0.95 }}
                                  className="absolute right-0 bottom-6 w-64 p-2.5 rounded-xl bg-slate-900 text-white text-[11px] shadow-xl z-30 pointer-events-none border border-slate-700"
                                >
                                  <div className="font-bold text-cyan-300 mb-0.5">Transparent Formula:</div>
                                  <div>Score evaluates monthly cost vs your safe discretionary cash buffer. Click icon for full math breakdown.</div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                        <div className="text-2xl font-black text-slate-800">{dynamicMetrics.score} / 100</div>
                      </div>
                      <div className="w-12 h-12 rounded-full bg-white border-2 border-slate-200 flex items-center justify-center font-bold text-sm text-slate-800 shadow-xs">
                        {dynamicMetrics.score}%
                      </div>
                    </div>
                  </div>

                  {/* ⏱️ Interactive Timeline Selector Tabs */}
                  <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Clock size={14} className="text-indigo-600" />
                        Target Savings Timeline
                      </span>
                      <span className="text-xs font-bold text-indigo-600">
                        {targetMonths === 1 ? '100% Upfront' : `${targetMonths} Months (${formatINR(dynamicMetrics.monthlyCost)}/mo)`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                      {[
                        { label: 'Immediate', months: 1, desc: '100% Upfront' },
                        { label: '1 Month', months: 1, desc: 'Next Cycle' },
                        { label: '2.5 Months', months: 2.5, desc: '10 Weeks' },
                        { label: '3 Months', months: 3, desc: 'Quarterly' },
                        { label: '6 Months', months: 6, desc: '6 Parts' },
                      ].map((opt, idx) => {
                        const isSelected = targetMonths === opt.months && (opt.label !== 'Immediate' || targetMonths === 1);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setTargetMonths(opt.months)}
                            className={`py-2 px-2 rounded-xl text-xs font-bold transition flex flex-col items-center justify-center border ${
                              isSelected
                                ? 'bg-slate-900 text-white border-slate-800 shadow-xs'
                                : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            <span>{opt.label}</span>
                            <span className="text-[9px] opacity-75 font-normal">
                              {opt.months === 1
                                ? formatINR(dynamicMetrics.price)
                                : `${formatINR(Math.round(dynamicMetrics.price / opt.months))}/mo`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3 Humanized Telemetry Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* 1. Savings Timeline Impact */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
                        <Clock size={14} className="text-primary-600" />
                        Target Savings Pace
                      </div>
                      <div className="text-xl font-black text-slate-900">
                        {dynamicMetrics.isSplit
                          ? `${dynamicMetrics.months} mos (≈ ${dynamicMetrics.savingsTimelineWeeks} wks)`
                          : dynamicMetrics.savingsTimelineWeeks < 4
                          ? `${dynamicMetrics.savingsTimelineWeeks} weeks`
                          : `${dynamicMetrics.savingsTimelineMonths} months`}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {dynamicMetrics.isSplit
                          ? `Paced across ${dynamicMetrics.savingsTimelineWeeks} weeks with zero vault impact.`
                          : 'Time required to replenish this into your savings buffer.'}
                      </p>
                    </div>

                    {/* 2. Extra Money Status */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
                        <Percent size={14} className="text-amber-600" />
                        Safe Extra Cash Status
                      </div>
                      <div className={`text-xl font-black ${
                        dynamicMetrics.remainingPool >= 0 ? 'text-slate-900' : 'text-rose-600'
                      }`}>
                        {dynamicMetrics.remainingPool >= 0
                          ? `${formatINR(dynamicMetrics.remainingPool)} left`
                          : `${formatINR(Math.abs(dynamicMetrics.remainingPool))} over limit`}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {dynamicMetrics.poolImpactPercent}% of safe extra cash used {dynamicMetrics.isSplit ? 'per month' : ''}.
                      </p>
                    </div>

                    {/* 3. Safety Cushion Cost */}
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
                      <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5 mb-1">
                        <ShieldCheck size={14} className="text-teal-600" />
                        Living Cushion Cost
                      </div>
                      <div className="text-xl font-black text-slate-900">
                        {dynamicMetrics.cushionDays} days {dynamicMetrics.isSplit ? '/mo' : ''}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Days of normal living buffer used by this {dynamicMetrics.isSplit ? 'installment' : 'purchase'}.
                      </p>
                    </div>
                  </div>

                  {/* 🎯 DYNAMIC CATEGORY SACRIFICE PLAN (The Complex Calculation UI) */}
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white shadow-lg border border-indigo-500/30 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-indigo-500/20 pb-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <Target size={16} className="text-cyan-400" />
                          <h4 className="text-sm font-bold text-white tracking-tight">
                            {dynamicMetrics.categoryCuts && dynamicMetrics.categoryCuts.length > 0 ? 'Dynamic Sacrifice Plan' : 'Target Monthly Savings Goal'}
                          </h4>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          {dynamicMetrics.categoryCuts && dynamicMetrics.categoryCuts.length > 0 
                            ? 'Mathematically calculated category adjustments to fund this purchase.' 
                            : 'Fund this comfortably without touching core bills or savings.'}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-cyan-500/20 border border-cyan-400/30 text-cyan-300 text-[10px] font-bold self-start sm:self-auto flex items-center gap-1">
                        <ShieldCheck size={12} />
                        100% Protected Vault
                      </span>
                    </div>

                    {/* Show Category Cuts if Shortfall Exists */}
                    {dynamicMetrics.categoryCuts && dynamicMetrics.categoryCuts.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] text-amber-300 uppercase tracking-wider font-bold flex items-center gap-1.5">
                          <AlertTriangle size={13} />
                          Required Adjustments (₹{dynamicMetrics.shortfall?.toLocaleString('en-IN')}/mo shortfall)
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {dynamicMetrics.categoryCuts.map((cut, idx) => (
                            <div key={idx} className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between">
                              <div>
                                <div className="text-xs font-bold text-white">{cut.category}</div>
                                <div className="text-[10px] text-slate-400">Cut {cut.percentCut}%</div>
                              </div>
                              <div className="text-right">
                                <div className="text-sm font-black text-rose-400">-₹{cut.cutAmount.toLocaleString('en-IN')}</div>
                                <div className="text-[10px] text-slate-400">New: ₹{cut.newBudget.toLocaleString('en-IN')}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Unified Savings Target Panel */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-4 rounded-xl bg-white/5 border border-white/10 flex flex-col justify-between">
                        <div>
                          <div className="text-[11px] text-cyan-300 uppercase tracking-wider font-bold flex items-center gap-1.5">
                            <Clock size={13} />
                            {dynamicMetrics.isSplit ? 'Target Monthly Pace' : 'Upfront Allocation'}
                          </div>
                          <div className="text-2xl font-black text-white mt-1.5">
                            {formatINR(dynamicMetrics.monthlyCost)}
                            <span className="text-xs text-slate-400 font-normal ml-1">
                              {dynamicMetrics.isSplit ? '/ month' : ' upfront'}
                            </span>
                          </div>
                        </div>
                        <div className="text-[11px] text-slate-300 mt-2 pt-2 border-t border-white/10">
                          {dynamicMetrics.isSplit ? (
                            <>≈ <strong className="text-cyan-300">{formatINR(dynamicMetrics.weeklyCost)}/week</strong> over <strong>{dynamicMetrics.months} months</strong></>
                          ) : (
                            <>One-time purchase from your safe discretionary spending buffer</>
                          )}
                        </div>
                      </div>

                      {/* AI Coach Advice */}
                      <div className="p-4 rounded-xl bg-white/5 border border-white/10 flex flex-col justify-between">
                        <div>
                          <div className="text-[11px] text-emerald-300 uppercase tracking-wider font-bold flex items-center gap-1.5">
                            <Sparkles size={13} />
                            AI Coach Insight
                          </div>
                          <p className="text-xs text-slate-200 mt-1.5 leading-relaxed">
                            {simResult.psychologyAdvice || dynamicMetrics.gentleTip}
                          </p>
                        </div>
                        <div className="text-[10px] text-emerald-400 mt-2 font-medium flex items-center gap-1">
                          <CheckCircle2 size={12} />
                          {simResult.alternativeAction || 'Zero impact on rent, utility bills, or emergency savings.'}
                        </div>
                      </div>
                    </div>

                    {/* 100% Protected Vault Guarantee Badge */}
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                        <ShieldCheck size={15} />
                        <span>Essential Bills, Rent & Savings Vault:</span>
                      </div>
                      <strong className="text-emerald-400 font-bold">₹0 Touched (100% Protected)</strong>
                    </div>
                  </div>

                  {/* Step 3 Action Buttons */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setWizardStep(2)}
                      className="btn-secondary py-2.5 px-4 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <ArrowLeft size={14} />
                      <span>Adjust Alternatives & Prices</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => close()}
                      className="premium-btn py-2.5 px-5 text-xs font-bold rounded-2xl shadow-md active:scale-95"
                    >
                      <span>Done & Apply Plan</span>
                    </button>
                  </div>
                </motion.div>
              )}
    </>
  );
}
