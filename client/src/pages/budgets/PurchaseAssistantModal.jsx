import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../../services/api.js';
import { formatINR } from '../../utils/currency.js';
import { ShieldCheck, Sparkles, RefreshCw, Clock, X, CheckCircle2, AlertTriangle, IndianRupee, ArrowRight, ArrowLeft, Percent, Check, Loader2, Target, Info, Calculator } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import { computePurchaseMetrics } from './pacing.js';

const SIMULATION_LOADING_STEPS = [
  '🔍 Searching Amazon.in & Flipkart for live alternatives...',
  '📊 Analyzing current market prices & availability...',
  '💰 Calculating savings timeline & cushion impact...',
  '🎯 Building your personalized sacrifice plan...',
];

const samplePurchases = [
  { item: 'Apple AirPods', amount: 14900, category: 'Shopping', icon: '🎧' },
  { item: 'Zara Trench Jacket', amount: 4990, category: 'Shopping', icon: '🧥' },
  { item: 'Mountain Bike', amount: 20000, category: 'Shopping', icon: '🚲' },
  { item: 'Weekend Staycation', amount: 11500, category: 'Entertainment', icon: '🏖️' },
  { item: 'Philips Air Fryer', amount: 6490, category: 'Shopping', icon: '🍳' },
  { item: 'Fine Dining Dinner', amount: 2800, category: 'Food', icon: '🍷' },
  { item: 'Flagship Smartphone', amount: 69900, category: 'Shopping', icon: '📱' },
];

/** Smart Purchase Checker: multi-step "can I afford this?" wizard. Owns all of its own state. */
export default function PurchaseAssistantModal({ isOpen, onClose }) {
  const showFrictionModal = isOpen;
  const setShowFrictionModal = (v) => { if (!v) onClose(); };
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [showFormulaTooltip, setShowFormulaTooltip] = useState(false);
  const [wizardStep, setWizardStep] = useState(1); // 1: Input & Market Price, 2: Smart Alternatives, 3: Timeline & Plan
  const [simItem, setSimItem] = useState('');
  const [simAmount, setSimAmount] = useState('');
  const [simCategory, setSimCategory] = useState('Shopping');
  const [marketData, setMarketData] = useState(null);
  const [isEstimatingMarket, setIsEstimatingMarket] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simLoadingStepIndex, setSimLoadingStepIndex] = useState(0);
  const [simResult, setSimResult] = useState(null);
  const [targetMonths, setTargetMonths] = useState(1);

  // Cycle through status messages while calculating
  useEffect(() => {
    let interval;
    if (simulating) {
      setSimLoadingStepIndex(0);
      interval = setInterval(() => {
        setSimLoadingStepIndex((prev) => (prev + 1) % SIMULATION_LOADING_STEPS.length);
      }, 700);
    }
    return () => { if (interval) clearInterval(interval); };
  }, [simulating]);

  // 💡 AI Market Price Lookup — always fresh, no client-side cache
  // 💡 AI Market Price Lookup — always fresh with Indian Category Price Floor enforcement
  const handleMarketLookup = async (itemToLookup = simItem, priceToLookup = simAmount, forceSet = false) => {
    const query = itemToLookup?.trim();
    if (!query) return;

    const currentPrice = parseFloat(priceToLookup || 0);
    setIsEstimatingMarket(true);
    try {
      const res = await api.post('/budgets/market-estimate', { item: query, price: currentPrice });
      if (res.data) {
        setMarketData(res.data);
        const shouldUpdatePrice = forceSet || !simAmount || parseFloat(simAmount) <= 0 || res.data.isBelowFloor;
        if (shouldUpdatePrice && res.data.estimatedPrice) {
          setSimAmount(res.data.estimatedPrice.toString());
        }
        if (res.data.suggestedCategory) {
          setSimCategory(res.data.suggestedCategory);
        }
        if (res.data.isBelowFloor && res.data.floorWarning) {
          toast.info(res.data.floorWarning, { duration: 4000 });
        }
      }
    } catch (err) {
      console.warn('Market lookup error:', err);
    } finally {
      setIsEstimatingMarket(false);
    }
  };

  // 🛡️ Run Multi-Step Pre-Spend Purchase Check
  const handleRunFrictionCheck = async (e, targetStep = 2) => {
    e?.preventDefault();
    let amt = parseFloat(simAmount);
    if (!simItem.trim() || isNaN(amt) || amt <= 0) {
      toast.error('Please enter a valid item name and purchase amount.');
      return;
    }

    // Category Price Floor Guard: If user entered an unrealistically low price (e.g. ₹11 for bike)
    if (marketData?.isBelowFloor && marketData?.minFloor && amt < marketData.minFloor) {
      const benchmarkPrice = marketData.estimatedPrice || marketData.minFloor;
      toast.info(`Adjusting to realistic market benchmark of ₹${benchmarkPrice.toLocaleString('en-IN')} for ${simItem.trim()}`);
      amt = benchmarkPrice;
      setSimAmount(benchmarkPrice.toString());
    }

    setSimulating(true);
    try {
      // Always fetch fresh market estimate for the exact item+price the user entered
      const [res, marketRes] = await Promise.all([
        api.post('/budgets/friction-check', {
          item: simItem.trim(),
          amount: amt,
          category: simCategory,
          timelineMonths: parseFloat(targetMonths || 1),
        }),
        api.post('/budgets/market-estimate', { item: simItem.trim(), price: amt }).catch(() => null),
      ]);

      if (res?.data) setSimResult(res.data);
      if (marketRes?.data) setMarketData(marketRes.data);
      setWizardStep(targetStep);
    } catch (err) {
      console.error('Purchase check error:', err);
      toast.error('Failed to evaluate purchase safety.');
    } finally {
      setSimulating(false);
    }
  };

  // ✨ Switch to AI-Recommended Alternative & Live Recalculate
  const handleSwitchAlternative = (alt) => {
    const newPrice = alt.price;
    const newPriceStr = newPrice.toString();
    setSimItem(alt.name);
    setSimAmount(newPriceStr);
    toast.success(`Switched to ${alt.name}! Saves ₹${alt.savings?.toLocaleString('en-IN')} 🎉`);
    try {
      confetti({
        particleCount: 40,
        spread: 60,
        origin: { y: 0.6 }
      });
    } catch (e) {}

    // Auto-recalculate friction check with new alternative price and transition to Step 3
    setSimulating(true);
    const frictionPromise = api.post('/budgets/friction-check', {
      item: alt.name,
      amount: newPrice,
      category: simCategory,
      timelineMonths: parseFloat(targetMonths || 1),
    });

    const marketPromise = api.post('/budgets/market-estimate', {
      item: alt.name,
      price: newPrice,
    }).catch(() => null);

    Promise.all([frictionPromise, marketPromise])
      .then(([res, marketRes]) => {
        if (res?.data) {
          setSimResult(res.data);
        }
        if (marketRes?.data) {
          setMarketData(marketRes.data);
        }
        setWizardStep(3);
      })
      .catch((err) => {
        console.error('Error switching alternative:', err);
        setWizardStep(3);
      })
      .finally(() => {
        setSimulating(false);
      });
  };

  const selectSamplePurchase = (sample) => {
    setSimItem(sample.item);
    setSimAmount(sample.amount.toString());
    setSimCategory(sample.category);
    setSimResult(null);
    setWizardStep(1);
    handleMarketLookup(sample.item, sample.amount);
  };

  // 🔄 UNFILTERED DIRECT AI ALTERNATIVES: Trusting backend completely without fake math scaling
  const dynamicAlternatives = useMemo(() => {
    if (!marketData?.alternatives || !Array.isArray(marketData.alternatives)) return [];
    return marketData.alternatives;
  }, [marketData]);

  const dynamicMetrics = useMemo(() => computePurchaseMetrics(simResult, targetMonths), [simResult, targetMonths]);

  return (
    <>
      {/* 7. Universal Multi-Step Interactive Purchase Assistant Modal */}
      <AnimatePresence>
        {showFrictionModal && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !simulating) {
                setShowFrictionModal(false);
              }
            }}
            className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', damping: 25, stiffness: 350 }}
              onClick={(e) => e.stopPropagation()}
              className={`relative w-full max-w-3xl bg-white rounded-3xl p-5 sm:p-7 shadow-2xl overflow-y-auto my-auto max-h-[90vh] transition-all duration-500 border ${
                simulating
                  ? 'border-indigo-500/60 shadow-[0_0_40px_rgba(99,102,241,0.25)]'
                  : 'border-slate-200'
              }`}
            >
              {/* Futuristic Scanning Line */}
              {simulating && (
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '100%' }}
                  transition={{ repeat: Infinity, duration: 1.4, ease: 'linear' }}
                  className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-indigo-500 z-20"
                />
              )}

              {/* Modal Header */}
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-white shadow-md transition-all duration-300 ${
                    simulating
                      ? 'bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-indigo-500/30 ring-4 ring-indigo-100'
                      : 'bg-gradient-to-br from-primary-600 to-indigo-600'
                  }`}>
                    <Sparkles size={20} className={simulating ? 'animate-pulse text-cyan-200' : ''} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
                        Smart Purchase Assistant
                      </h3>
                      {simulating && (
                        <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200/80 text-[10px] font-bold text-indigo-600 animate-pulse">
                          Evaluating...
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      Dynamic market intelligence, AI alternatives & guilt-free sacrifice planning.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !simulating && setShowFrictionModal(false)}
                  disabled={simulating}
                  className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-40 transition"
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>

              {/* 🧭 Multi-Step Interactive Wizard Progress Bar */}
              <div className="grid grid-cols-3 gap-2 mb-5 p-1 bg-slate-100/90 rounded-2xl">
                {[
                  { step: 1, label: '1. Item & Price', icon: '🛍️' },
                  { step: 2, label: '2. Smart Alternatives', icon: '💡' },
                  { step: 3, label: '3. Timeline & Plan', icon: '🎯' },
                ].map((s) => {
                  const isActive = wizardStep === s.step;
                  const isCompleted = wizardStep > s.step;
                  return (
                    <button
                      key={s.step}
                      type="button"
                      disabled={simulating}
                      onClick={() => {
                        if (s.step === 1 || simResult) {
                          setWizardStep(s.step);
                        }
                      }}
                      className={`py-2 px-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs border border-slate-200/80'
                          : isCompleted
                          ? 'text-primary-700 hover:bg-white/60'
                          : 'text-slate-400 hover:text-slate-600'
                      }`}
                    >
                      <span className="text-xs">{s.icon}</span>
                      <span className="hidden sm:inline truncate">{s.label}</span>
                      <span className="sm:hidden">{s.step}</span>
                      {isCompleted && <Check size={13} className="text-emerald-500 shrink-0 ml-0.5" />}
                    </button>
                  );
                })}
              </div>

              {/* ⚡ LIVE AI SCANNING CARD (DURING SIMULATION) */}
              <AnimatePresence>
                {simulating && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.98, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98, y: -10 }}
                    className="mb-5"
                  >
                    <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-indigo-500/40 text-white relative overflow-hidden shadow-xl">
                      <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/10 blur-2xl pointer-events-none rounded-full" />
                      <div className="absolute bottom-0 left-0 w-32 h-32 bg-indigo-500/20 blur-2xl pointer-events-none rounded-full" />

                      <div className="flex items-center gap-3.5 relative z-10">
                        <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shadow-inner">
                          <Sparkles size={22} className="animate-spin text-cyan-300" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-cyan-400 flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping" />
                              AI Decision Intelligence
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              Step {simLoadingStepIndex + 1} / 4
                            </span>
                          </div>
                          <div className="h-6 overflow-hidden mt-1">
                            <AnimatePresence mode="wait">
                              <motion.p
                                key={simLoadingStepIndex}
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -8 }}
                                transition={{ duration: 0.22 }}
                                className="text-sm font-bold text-white tracking-tight"
                              >
                                {SIMULATION_LOADING_STEPS[simLoadingStepIndex]}
                              </motion.p>
                            </AnimatePresence>
                          </div>
                        </div>
                      </div>

                      {/* Multi-step progress bar */}
                      <div className="w-full bg-white/10 rounded-full h-1.5 mt-4 overflow-hidden relative">
                        <motion.div
                          className="h-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-teal-300 rounded-full"
                          initial={{ width: '25%' }}
                          animate={{
                            width:
                              simLoadingStepIndex === 0
                                ? '30%'
                                : simLoadingStepIndex === 1
                                ? '60%'
                                : simLoadingStepIndex === 2
                                ? '85%'
                                : '98%',
                          }}
                          transition={{ duration: 0.45, ease: 'easeOut' }}
                        />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* ======================================================= */}
              {/* STEP 1: INPUT & MARKET PRICE LOOKUP                    */}
              {/* ======================================================= */}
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

              {/* ======================================================= */}
              {/* STEP 2: SMART COMPARISON & ALTERNATIVES                */}
              {/* ======================================================= */}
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

              {/* ======================================================= */}
              {/* STEP 3: TIMELINE SELECTION & SACRIFICE PLAN             */}
              {/* ======================================================= */}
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
                      onClick={() => setShowFrictionModal(false)}
                      className="premium-btn py-2.5 px-5 text-xs font-bold rounded-2xl shadow-md active:scale-95"
                    >
                      <span>Done & Apply Plan</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 📐 FORMULA INFO & TRANSPARENCY MODAL */}
      <AnimatePresence>
        {showFormulaModal && (
          <div
            className="fixed inset-0 z-60 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowFormulaModal(false)}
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
                  onClick={() => setShowFormulaModal(false)}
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
