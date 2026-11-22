import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Link } from 'react-router-dom';
import { formatINR } from '../utils/currency.js';
import { ShieldCheck, Zap, Sparkles, RefreshCw, Edit3, Gauge, Clock, Sliders, X, TrendingUp, IndianRupee, Target } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import { categoryIcons } from '../utils/categories.js';
import PurchaseAssistantModal from './budgets/PurchaseAssistantModal.jsx';
import { computePacingMetrics } from './budgets/pacing.js';

export default function Budgets() {
  const { user } = useAuth();
  const [budgets, setBudgets] = useState([]);
  const [monthlyIncome, setMonthlyIncome] = useState(0);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);

  // Modals state
  const [showRecalibrateModal, setShowRecalibrateModal] = useState(false);
  const [showFrictionModal, setShowFrictionModal] = useState(false);
  const [recalibrateLimit, setRecalibrateLimit] = useState('');
  const [editingBudget, setEditingBudget] = useState(null);
  const [newAmountInput, setNewAmountInput] = useState('');

  const isAnyModalOpen = Boolean(showRecalibrateModal || editingBudget || showFrictionModal);

  useEffect(() => {
    if (isAnyModalOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow || 'unset';
      };
    } else {
      document.body.style.overflow = 'unset';
    }
  }, [isAnyModalOpen]);

  const loadBudgets = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const now = new Date();
      const month = now.getMonth() + 1;
      const year = now.getFullYear();

      const res = await api.get(`/budgets?month=${month}&year=${year}`);
      setBudgets(Array.isArray(res.data.budgets) ? res.data.budgets : []);
      setMonthlyIncome(res.data.monthlyIncome || 0);
    } catch (err) {
      console.error('Failed to load guardrails:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadBudgets(false);

    // 1. Background Polling Interval (every 4s for instant Telegram sync)
    const interval = setInterval(() => {
      loadBudgets(true);
    }, 15000);

    // 2. Window Focus Re-fetch
    const handleFocus = () => {
      loadBudgets(true);
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  // ==========================================
  // ⚡ DYNAMIC BURN-RATE, PACING & ZERO-GUILT POOL
  // ==========================================
  const pacingMetrics = useMemo(() => computePacingMetrics(budgets), [budgets]);

  // Open Recalibrate Modal with current limit
  const openRecalibrateModal = () => {
    setRecalibrateLimit(
      pacingMetrics.totalAllocated > 0
        ? pacingMetrics.totalAllocated.toString()
        : monthlyIncome > 0
        ? monthlyIncome.toString()
        : '12000'
    );
    setShowRecalibrateModal(true);
  };

  // Submit AI Recalibration
  const handleRecalibrateSubmit = async (e) => {
    e.preventDefault();
    const limitNum = parseFloat(recalibrateLimit);
    if (!limitNum || isNaN(limitNum) || limitNum <= 0) {
      toast.error('Please enter a valid monthly limit.');
      return;
    }

    setGenerating(true);
    try {
      const res = await api.post('/budgets/generate-ai', {
        monthly_limit: limitNum,
        total_budget: limitNum,
      });

      confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
      toast.success(res.data.message || `AI Guardrails recalibrated to ${formatINR(limitNum)}!`);
      setShowRecalibrateModal(false);
      loadBudgets();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Failed to recalibrate guardrails.');
    } finally {
      setGenerating(false);
    }
  };

  // Submit Individual Category Limit Update
  const handleSaveBudgetUpdate = async (e) => {
    e.preventDefault();
    if (!editingBudget || !newAmountInput) return;
    try {
      await api.put(`/budgets/${editingBudget.id}`, {
        amount: parseFloat(newAmountInput),
      });
      toast.success(
        `Updated ${editingBudget.category_name} ceiling to ${formatINR(parseFloat(newAmountInput))}!`
      );
      setEditingBudget(null);
      setNewAmountInput('');
      loadBudgets();
    } catch (err) {
      toast.error('Failed to update guardrail');
    }
  };

  const openEditCategory = (b) => {
    setEditingBudget(b);
    setNewAmountInput(b.amount.toString());
  };


  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6 p-6 sm:p-8 max-w-7xl mx-auto"
    >
      {/* 1. Header & Telegram Sync Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-primary-600 font-bold text-xs tracking-wider uppercase">
            <ShieldCheck size={16} />
            Smart Spending Telemetry
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-1">
            AI Spending Guardrails
          </h1>
          <p className="text-slate-500 text-sm mt-1">
            Real-time burn rate velocity, safe spending pool & purchase safety checker.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {/* Telegram Sync Indicator (reflects real link state) */}
          {user?.telegram_linked ? (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs font-semibold shadow-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Telegram Sync Active</span>
            </div>
          ) : (
            <Link
              to="/categories"
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-100"
            >
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <span>Link Telegram</span>
            </Link>
          )}

          <button
            onClick={() => loadBudgets(false)}
            className="p-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 shadow-xs transition"
            title="Refresh Guardrails"
          >
            <RefreshCw size={15} />
          </button>

          {/* Smart Purchase Checker Trigger */}
          <button
            onClick={() => setShowFrictionModal(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs flex items-center gap-2 active:scale-95 transition border border-slate-800"
            title="Smart Purchase Checker & Goal Plan"
          >
            <Sparkles size={14} className="text-amber-400" />
            <span>Smart Purchase Checker</span>
          </button>

          <button
            onClick={openRecalibrateModal}
            disabled={generating}
            className="premium-btn px-4 py-2 flex items-center gap-2 text-xs font-semibold shadow-md active:scale-95 transition"
          >
            <Sparkles size={15} />
            {generating ? 'Recalibrating...' : 'Recalibrate AI'}
          </button>
        </div>
      </div>

      {/* 2. Top Row: Zero-Guilt Pool Hero Card & Burn-Rate Speedometer */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* 💎 HERO CARD 1: THE "ZERO-GUILT POOL" METRIC PANEL */}
        <div className="glass-card p-6 sm:p-7 bg-gradient-to-br from-emerald-600 via-teal-700 to-emerald-900 text-white shadow-xl relative overflow-hidden rounded-3xl border border-emerald-500/30 flex flex-col justify-between">
          <div className="absolute -right-16 -bottom-16 w-60 h-60 rounded-full bg-white/10 blur-2xl pointer-events-none" />

          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="text-xs font-bold text-emerald-200 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck size={16} />
                Zero-Guilt Pool Available
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-[11px] font-bold text-emerald-100 border border-white/20">
                Available to spend
              </span>
            </div>

            <div className="text-3xl sm:text-4xl font-extrabold tracking-tight">
              {formatINR(pacingMetrics.zeroGuiltPool)}
            </div>

            <p className="text-xs text-emerald-100/90 mt-1.5 leading-relaxed">
              Safe cash for dining, shopping & fun. Bills & Savings Vault are 100% isolated and protected.
            </p>
          </div>

          <div className="pt-4 mt-4 border-t border-emerald-500/30 space-y-2">
            <div className="flex justify-between text-xs text-emerald-100 font-medium">
              <span>Discretionary Pool Consumed</span>
              <span>{pacingMetrics.zeroGuiltUsagePercent}%</span>
            </div>
            <div className="w-full bg-black/20 rounded-full h-2 overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pacingMetrics.zeroGuiltUsagePercent}%` }}
                transition={{ duration: 1 }}
                className="h-full bg-white rounded-full"
              />
            </div>
            <div className="flex justify-between text-[11px] text-emerald-200 pt-1">
              <span>Safe Daily Discretionary:</span>
              <strong className="text-white font-bold">{formatINR(pacingMetrics.zeroGuiltDailyVelocity)}/day</strong>
            </div>
          </div>
        </div>

        {/* ⚡ CARD 2: MAIN BURN-RATE SPEEDOMETER (Spans 2 cols) */}
        <div className="lg:col-span-2 glass-card p-6 sm:p-7 bg-gradient-to-br from-slate-900 via-slate-850 to-slate-900 text-white shadow-xl relative overflow-hidden rounded-3xl border border-slate-800 flex flex-col justify-between">
          <div className="absolute -right-20 -bottom-20 w-80 h-80 rounded-full bg-primary-500/10 blur-3xl pointer-events-none" />

          {/* Top Spend Row */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Gauge size={14} className="text-primary-400" />
                  Monthly Burn Rate & Pacing
                </div>
                <div
                  onClick={openRecalibrateModal}
                  className="text-3xl sm:text-4xl font-extrabold text-white mt-1 flex items-baseline gap-2 cursor-pointer group"
                  title="Click to recalibrate total monthly limit"
                >
                  <span>{formatINR(pacingMetrics.totalSpent)}</span>
                  <span className="text-base font-normal text-slate-400 group-hover:text-primary-300 transition flex items-center gap-1">
                    / {formatINR(pacingMetrics.totalBudget)} ceiling
                    <Edit3 size={13} className="opacity-0 group-hover:opacity-100 transition text-primary-400" />
                  </span>
                </div>
              </div>

              {/* Status Badge */}
              <div className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 self-start sm:self-auto ${pacingMetrics.burnStatus.badgeClass}`}>
                <span className={`w-2 h-2 rounded-full ${pacingMetrics.burnStatus.dotClass}`} />
                <span>{pacingMetrics.burnStatus.label}</span>
              </div>
            </div>

            {/* Benchmark Track Bar */}
            <div className="space-y-1.5 mb-4">
              <div className="flex justify-between text-xs text-slate-300 font-medium">
                <span>
                  Budget Used: <strong>{pacingMetrics.budgetUsagePercent.toFixed(0)}%</strong>
                </span>
                <span>
                  Cycle Day: <strong>{pacingMetrics.currentDay} of {pacingMetrics.daysInMonth} ({pacingMetrics.monthProgressPercent}%)</strong>
                </span>
              </div>

              <div className="relative w-full bg-slate-800 rounded-full h-2.5 overflow-hidden border border-slate-700/60">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, pacingMetrics.budgetUsagePercent)}%` }}
                  transition={{ duration: 1, ease: 'easeOut' }}
                  className={`h-full rounded-full ${
                    pacingMetrics.budgetUsagePercent > 100
                      ? 'bg-rose-500'
                      : pacingMetrics.budgetUsagePercent > pacingMetrics.monthProgressPercent + 10
                      ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                      : 'bg-gradient-to-r from-teal-400 to-emerald-500'
                  }`}
                />
                {/* Benchmark Needle */}
                <div
                  style={{ left: `${pacingMetrics.monthProgressPercent}%` }}
                  className="absolute top-0 bottom-0 w-0.5 bg-white/80 shadow-sm z-10"
                  title={`Day ${pacingMetrics.currentDay} Target Benchmark`}
                />
              </div>

              <div className="flex justify-between text-[11px] text-slate-400 pt-0.5">
                <span>{formatINR(pacingMetrics.remainingBudget)} remaining buffer</span>
                <span>{pacingMetrics.burnStatus.description}</span>
              </div>
            </div>
          </div>

          {/* 4-Column Bottom Telemetry Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-800/80">
            <div className="p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/40">
              <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                <Zap size={11} className="text-amber-400" />
                Daily Burn
              </div>
              <div className="text-sm font-bold text-white mt-0.5">
                {formatINR(pacingMetrics.currentDailyBurn)}/d
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/40">
              <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                <ShieldCheck size={11} className="text-emerald-400" />
                Safe Daily Cap
              </div>
              <div className="text-sm font-bold text-emerald-400 mt-0.5">
                {formatINR(pacingMetrics.safeDailyVelocity)}/d
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/40">
              <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                <TrendingUp size={11} className="text-blue-400" />
                Safe Weekly
              </div>
              <div className="text-sm font-bold text-blue-300 mt-0.5">
                {formatINR(pacingMetrics.safeWeeklyVelocity)}/w
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-800/50 border border-slate-700/40">
              <div className="text-[10px] text-slate-400 font-medium flex items-center gap-1">
                <Clock size={11} className="text-teal-400" />
                Runway Left
              </div>
              <div className="text-sm font-bold text-teal-300 mt-0.5">
                {pacingMetrics.daysRemaining} days
              </div>
            </div>
          </div>
        </div>
      </div>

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
              Click "Recalibrate AI" to establish automated spending limits!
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

      {/* 5. Interactive "Recalibrate AI" Modal */}
      <AnimatePresence>
        {showRecalibrateModal && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !generating) {
                setShowRecalibrateModal(false);
              }
            }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleRecalibrateSubmit}
              className="glass-card p-6 w-full max-w-md space-y-4 bg-white shadow-2xl border border-slate-200 rounded-3xl my-auto max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 rounded-xl bg-primary-100 text-primary-600">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-800">Recalibrate AI Guardrails</h3>
                    <p className="text-[11px] text-slate-500">Auto-distributes limits & recalculates daily burn</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRecalibrateModal(false)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Total Limit Input */}
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                  Total Monthly Spending Ceiling (₹)
                </label>
                <div className="relative">
                  <IndianRupee size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="number"
                    step="500"
                    placeholder="e.g. 12000"
                    className="input-premium pl-9 text-base font-bold text-slate-900 w-full"
                    value={recalibrateLimit}
                    onChange={(e) => setRecalibrateLimit(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>

              {/* Quick Presets */}
              <div>
                <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
                  Quick Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['8000', '12000', '15000', '20000', '25000', '50000'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRecalibrateLimit(preset)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-semibold border transition ${
                        recalibrateLimit === preset
                          ? 'border-primary-500 bg-primary-50 text-primary-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      ₹{parseInt(preset).toLocaleString('en-IN')}
                    </button>
                  ))}
                  {monthlyIncome > 0 && (
                    <button
                      type="button"
                      onClick={() => setRecalibrateLimit(monthlyIncome.toString())}
                      className="px-2.5 py-1 rounded-xl text-xs font-semibold border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition"
                    >
                      Match Income (₹{monthlyIncome.toLocaleString('en-IN')})
                    </button>
                  )}
                </div>
              </div>

              {/* Live Preview of Recalculated Velocities */}
              {parseFloat(recalibrateLimit) > 0 && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-500">
                    <span>Target Safe Daily Spend:</span>
                    <strong className="text-emerald-700 font-bold">
                      ₹{Math.round(parseFloat(recalibrateLimit) / pacingMetrics.daysInMonth).toLocaleString('en-IN')}/day
                    </strong>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Target Safe Weekly Runway:</span>
                    <strong className="text-slate-800 font-bold">
                      ₹{Math.round((parseFloat(recalibrateLimit) / pacingMetrics.daysInMonth) * 7).toLocaleString('en-IN')}/wk
                    </strong>
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="submit"
                  disabled={generating}
                  className="premium-btn flex-1 py-3 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Sparkles size={14} />
                  {generating ? 'Calculating...' : 'Apply & Recalculate'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowRecalibrateModal(false)}
                  className="btn-secondary flex-1 py-3 text-xs"
                >
                  Cancel
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* 6. Interactive Category Limit Adjustment Modal */}
      <AnimatePresence>
        {editingBudget && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setEditingBudget(null);
              }
            }}
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          >
            <motion.form
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveBudgetUpdate}
              className="glass-card p-6 w-full max-w-sm space-y-4 bg-white shadow-2xl border border-slate-200 rounded-3xl my-auto max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center text-lg border border-slate-200">
                    {categoryIcons[editingBudget.category_name] || '📦'}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-800">
                      {editingBudget.category_name} Guardrail
                    </h3>
                    <p className="text-[10px] text-slate-400">Spent so far: {formatINR(parseFloat(editingBudget.spent || 0))}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingBudget(null)}
                  className="text-slate-400 hover:text-slate-600 p-1"
                >
                  <X size={16} />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">
                  Monthly Limit Ceiling (₹)
                </label>
                <div className="relative">
                  <IndianRupee size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="number"
                    step="100"
                    className="input-premium pl-9 text-base font-bold text-slate-900 w-full"
                    value={newAmountInput}
                    onChange={(e) => setNewAmountInput(e.target.value)}
                    required
                    autoFocus
                  />
                </div>
              </div>

              {parseFloat(newAmountInput) > 0 && (
                <div className="p-2.5 rounded-xl bg-slate-50 text-[11px] text-slate-600 flex justify-between">
                  <span>New Safe Daily Velocity:</span>
                  <strong className="text-slate-900">
                    ₹{Math.max(0, Math.round((parseFloat(newAmountInput) - parseFloat(editingBudget.spent || 0)) / pacingMetrics.daysRemaining)).toLocaleString('en-IN')}/day
                  </strong>
                </div>
              )}

              <div className="flex gap-2.5 pt-1">
                <button type="submit" className="premium-btn flex-1 py-2.5 text-xs font-semibold">
                  Save Guardrail
                </button>
                <button
                  type="button"
                  onClick={() => setEditingBudget(null)}
                  className="btn-secondary flex-1 py-2.5 text-xs"
                >
                  Cancel
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      <PurchaseAssistantModal isOpen={showFrictionModal} onClose={() => setShowFrictionModal(false)} />
    </motion.div>
  );
}