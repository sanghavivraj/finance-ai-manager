import React, { useEffect, useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Link } from 'react-router-dom';
import { formatINR } from '../utils/currency.js';
import { useBudgets, useRefreshMoney } from '../lib/queries.js';
import { ShieldCheck, Sparkles, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
;
import PurchaseAssistantModal from './budgets/PurchaseAssistantModal.jsx';
import PacingHero from './budgets/PacingHero.jsx';
import GuardrailGrid from './budgets/GuardrailGrid.jsx';
import { RecalibrateDialog, LimitDialog } from './budgets/BudgetDialogs.jsx';
import { computePacingMetrics } from './budgets/pacing.js';

export default function Budgets() {
  const { user } = useAuth();
  const budgetsQ = useBudgets();
  const refresh = useRefreshMoney();
  const budgets = Array.isArray(budgetsQ.data?.budgets) ? budgetsQ.data.budgets : [];
  const monthlyIncome = budgetsQ.data?.monthlyIncome || 0;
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

  const loadBudgets = () => refresh();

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
      toast.success(res.data.message || `Spending limits recalibrated to ${formatINR(limitNum)}!`);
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
            Smart Spending Guardrails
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
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-100"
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
            {generating ? 'Recalibrating...' : 'Recalibrate'}
          </button>
        </div>
      </div>

      <PacingHero openRecalibrateModal={openRecalibrateModal} pacingMetrics={pacingMetrics} />

      <GuardrailGrid budgets={budgets} openEditCategory={openEditCategory} openRecalibrateModal={openRecalibrateModal} pacingMetrics={pacingMetrics} />

      <RecalibrateDialog
        open={showRecalibrateModal}
        onClose={() => setShowRecalibrateModal(false)}
        value={recalibrateLimit}
        setValue={setRecalibrateLimit}
        onSubmit={handleRecalibrateSubmit}
        busy={generating}
        monthlyIncome={monthlyIncome}
        metrics={pacingMetrics}
      />
      <LimitDialog
        budget={editingBudget}
        onClose={() => setEditingBudget(null)}
        value={newAmountInput}
        setValue={setNewAmountInput}
        onSubmit={handleSaveBudgetUpdate}
        metrics={pacingMetrics}
      />

      <PurchaseAssistantModal isOpen={showFrictionModal} onClose={() => setShowFrictionModal(false)} />
    </motion.div>
  );
}