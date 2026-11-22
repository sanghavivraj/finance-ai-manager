import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, IndianRupee, Loader2, Sparkles } from 'lucide-react';
import { formatINR } from '../../../utils/currency.js';
import { samplePurchases } from '../usePurchaseWizard.js';

export default function StepInput({ w }) {
  const { handleMarketLookup, handleRunFrictionCheck, isEstimatingMarket, marketData, selectSamplePurchase, setSimAmount, setSimCategory, setSimItem, simAmount, simItem, simulating, wizardStep } = w;
  return (
    <>
              {wizardStep === 1 && !simulating && (
                <motion.div
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 10 }}
                  className="space-y-4"
                >
                  <form onSubmit={(e) => handleRunFrictionCheck(e, 2)} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-7">
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                            Item or Purchase Name
                          </label>
                          <button
                            type="button"
                            onClick={() => handleMarketLookup(simItem, simAmount, true)}
                            disabled={!simItem.trim() || isEstimatingMarket}
                            className="text-[11px] text-primary-600 hover:text-primary-700 font-bold flex items-center gap-1 disabled:opacity-40 transition"
                          >
                            {isEstimatingMarket ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              <Sparkles size={12} />
                            )}
                            <span>Auto-Estimate Price</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          placeholder="e.g. Sony WH-1000XM5, Zara Coat, Goa Trip, Air Fryer..."
                          className="input-premium w-full text-sm font-medium"
                          value={simItem}
                          onChange={(e) => setSimItem(e.target.value)}
                          onBlur={() => {
                            if (simItem.trim() && (!simAmount || parseFloat(simAmount) <= 0)) {
                              handleMarketLookup(simItem);
                            }
                          }}
                          disabled={simulating}
                          required
                        />
                      </div>

                      <div className="sm:col-span-5">
                        <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                          Price (₹)
                        </label>
                        <div className="relative">
                          <IndianRupee size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="number"
                            placeholder="14900"
                            className="input-premium pl-8 text-sm font-bold w-full"
                            value={simAmount}
                            onChange={(e) => setSimAmount(e.target.value)}
                            disabled={simulating}
                            required
                          />
                        </div>
                      </div>
                    </div>

                    {/* ✨ AI Market Price Suggestion Banner with Category Price Floor Warning */}
                    {marketData && (
                      <motion.div
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={`p-3 rounded-2xl border flex flex-col gap-2 text-xs transition-all ${
                          marketData.isBelowFloor
                            ? 'bg-amber-50/90 border-amber-300/80 text-amber-950'
                            : 'bg-indigo-50/80 border-indigo-200/70 text-indigo-950'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{marketData.icon || '🛍️'}</span>
                            <div>
                              <span className="font-bold">AI Market Estimate: </span>
                              <span className={`font-extrabold ${marketData.isBelowFloor ? 'text-amber-800' : 'text-indigo-700'}`}>
                                {formatINR(marketData.estimatedPrice)}
                              </span>
                              {marketData.priceRange && (
                                <span className="text-[11px] text-slate-500 ml-1.5">
                                  (Typical range: {formatINR(marketData.priceRange.min)} – {formatINR(marketData.priceRange.max)})
                                </span>
                              )}
                            </div>
                          </div>
                          {parseFloat(simAmount) !== marketData.estimatedPrice && (
                            <button
                              type="button"
                              onClick={() => {
                                setSimAmount(marketData.estimatedPrice.toString());
                                if (marketData.suggestedCategory) setSimCategory(marketData.suggestedCategory);
                              }}
                              className={`px-2.5 py-1 rounded-xl text-white font-bold text-[11px] transition self-start sm:self-auto shrink-0 shadow-2xs ${
                                marketData.isBelowFloor
                                  ? 'bg-amber-600 hover:bg-amber-700'
                                  : 'bg-indigo-600 hover:bg-indigo-700'
                              }`}
                            >
                              {marketData.isBelowFloor ? `Use Realistic Price (${formatINR(marketData.estimatedPrice)})` : 'Use Suggested Price'}
                            </button>
                          )}
                        </div>

                        {marketData.floorWarning && (
                          <div className="flex items-start gap-1.5 text-[11px] text-amber-900 bg-amber-100/80 p-2 rounded-xl border border-amber-200/70 font-medium">
                            <span className="shrink-0">⚠️</span>
                            <span>{marketData.floorWarning}</span>
                          </div>
                        )}
                      </motion.div>
                    )}


                    {/* Quick Pre-fill Samples */}
                    <div className="pt-1">
                      <div className="text-[11px] font-semibold text-slate-400 mb-1.5">
                        Or test instant realistic examples:
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {samplePurchases.map((sample, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={simulating}
                            onClick={() => selectSamplePurchase(sample)}
                            className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-primary-50 hover:text-primary-700 text-[11px] font-medium text-slate-700 border border-slate-200/70 whitespace-nowrap transition flex items-center gap-1.5 disabled:opacity-50"
                          >
                            <span>{sample.icon}</span>
                            <span>{sample.item}</span>
                            <span className="font-bold text-slate-900">({formatINR(sample.amount)})</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Step 1 Action Button */}
                    <div className="pt-3 border-t border-slate-100 flex justify-end">
                      <button
                        type="submit"
                        disabled={simulating || !simItem.trim() || !simAmount || parseFloat(simAmount) <= 0}
                        className="premium-btn py-3 px-6 text-xs font-bold flex items-center gap-2 rounded-2xl shadow-md active:scale-95 disabled:opacity-50"
                      >
                        <Sparkles size={15} className="text-amber-300" />
                        <span>Analyze & Compare Alternatives</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
    </>
  );
}
