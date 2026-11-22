import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';
import { formatINR } from '../../../utils/currency.js';

export default function StepCompare({ w }) {
  const { dynamicAlternatives, handleSwitchAlternative, marketData, setWizardStep, simAmount, simCategory, simItem, simulating, wizardStep } = w;
  return (
    <>
              {wizardStep === 2 && !simulating && (
                <motion.div
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -10 }}
                  className="space-y-4"
                >
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-indigo-50 via-slate-50 to-primary-50 border border-indigo-100/80">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                        <Sparkles size={13} />
                        Your Selected Item
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-extrabold">
                        {simCategory}
                      </span>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                          <span>{marketData?.icon || '🛍️'}</span>
                          <span>{simItem}</span>
                        </h4>
                        <p className="text-xs text-slate-600 mt-0.5">
                          {marketData?.itemSummary || `Planned purchase of ${simItem} @ ${formatINR(parseFloat(simAmount))}`}
                        </p>
                      </div>
                      <div className="text-xl font-black text-slate-900 self-start sm:self-auto">
                        {formatINR(parseFloat(simAmount))}
                      </div>
                    </div>

                    {marketData?.costPerUse && (
                      <div className="mt-2.5 pt-2.5 border-t border-indigo-100 flex items-center justify-between text-xs text-indigo-900 font-medium">
                        <span>Cost-Per-Use Utility:</span>
                        <strong className="text-indigo-950 font-bold">{marketData.costPerUse}</strong>
                      </div>
                    )}
                  </div>

                  {/* AI Recommended Alternatives */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                        <RefreshCw size={13} className="text-primary-600" />
                        AI Value Comparison & Smarter Alternatives
                      </h4>
                      <span className="text-[10px] text-slate-400">Click any option to switch</span>
                    </div>

                    <div className="space-y-2.5">
                      {dynamicAlternatives && dynamicAlternatives.length > 0 ? (
                        dynamicAlternatives.map((alt, idx) => (
                          <div
                            key={idx}
                            className="p-3.5 rounded-2xl bg-white border border-slate-200 hover:border-primary-300 hover:shadow-md transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 group"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-sm font-extrabold text-slate-900">{alt.name}</span>
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                  {alt.badge || 'Smart Value'}
                                </span>
                                {alt.savings > 0 && (
                                  <span className="px-2 py-0.5 rounded-md bg-cyan-50 text-cyan-700 border border-cyan-200 text-[10px] font-extrabold">
                                    Save {formatINR(alt.savings)}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {alt.reason}
                              </p>
                            </div>

                            <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
                              <div className="text-right">
                                <div className="text-sm font-black text-slate-900">{formatINR(alt.price)}</div>
                                <div className="text-[10px] text-slate-400">real AI price</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSwitchAlternative(alt)}
                                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-primary-600 text-white text-xs font-bold transition shadow-xs flex items-center gap-1.5 group-hover:scale-102 cursor-pointer active:scale-95"
                              >
                                <Sparkles size={12} className="text-amber-300" />
                                <span>Switch</span>
                              </button>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-500 text-center">
                          Comparing market alternatives for "{simItem}"...
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Longevity & Utility Insight */}
                  {marketData?.valueInsight && (
                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 flex items-start gap-2 text-xs text-emerald-900">
                      <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <strong>Value Insight: </strong>
                        <span>{marketData.valueInsight}</span>
                      </div>
                    </div>
                  )}

                  {/* Step 2 Action Buttons */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setWizardStep(1)}
                      className="btn-secondary py-2.5 px-4 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <ArrowLeft size={14} />
                      <span>Back to Item</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWizardStep(3)}
                      className="premium-btn py-2.5 px-5 text-xs font-bold flex items-center gap-2 rounded-2xl shadow-md active:scale-95"
                    >
                      <span>Proceed to Timeline & Plan</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </motion.div>
              )}
    </>
  );
}
