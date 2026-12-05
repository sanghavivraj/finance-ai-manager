import { useState } from 'react';
import { motion } from 'framer-motion';
import api from '../services/api.js';
import { useGoals, useRefreshMoney } from '../lib/queries.js';
import WhatIfPlanner from '../components/plan/WhatIfPlanner.jsx';
import AutopilotRules from '../components/plan/AutopilotRules.jsx';
import { formatINR } from '../utils/currency.js';
import { PiggyBank, Plus, Sparkles, Calendar, Trash2, ArrowUpRight } from 'lucide-react';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import ConfirmModal from '../components/ConfirmModal.jsx';
import { NewGoalDialog, DepositDialog } from './goals/GoalDialogs.jsx';
import CountUp from '../components/anim/CountUp.jsx';
import GoalJar from '../components/anim/GoalJar.jsx';

const goalIcons = ['💰', '🚗', '🏠', '✈️', '💻', '🎓', '💍', '🛡️'];

export default function Goals() {
  const goalsQ = useGoals();
  const refresh = useRefreshMoney();
  const goals = goalsQ.data || [];
  const loading = goalsQ.isLoading;
  const [showAddModal, setShowAddModal] = useState(false);
  const [depositGoalId, setDepositGoalId] = useState(null);
  const [goalToDelete, setGoalToDelete] = useState(null);
  const [rainId, setRainId] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  
  const loadGoals = () => refresh();

  const handleCreateGoal = async (form) => {
    try {
      await api.post('/goals', {
        ...form,
        target: parseFloat(form.target),
        current: parseFloat(form.current || 0),
      });
      toast.success('🎉 Savings goal created!');
      setShowAddModal(false);
      loadGoals();
    } catch (err) {
      toast.error('Failed to create goal');
    }
  };

  const handleDeposit = async (amount) => {
    if (!depositGoalId || !amount) return;
    try {
      await api.post(`/goals/${depositGoalId}/deposit`, { amount });
      confetti({ particleCount: 70, spread: 60, origin: { y: 0.6 } });
      toast.success(`Deposited ${formatINR(amount)} into goal!`);
      const id = depositGoalId;
      setDepositGoalId(null);
      setRainId(id);
      setTimeout(() => setRainId(null), 2200);
      loadGoals();
    } catch (err) {
      toast.error('Deposit failed');
    }
  };

  const handleDeleteGoalClick = (goal) => {
    setGoalToDelete(goal);
  };

  const handleConfirmDeleteGoal = async () => {
    if (!goalToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/goals/${goalToDelete.id}`);
      toast.success('Goal deleted');
      setGoalToDelete(null);
      loadGoals();
    } catch (err) {
      toast.error('Failed to delete goal');
    } finally {
      setIsDeleting(false);
    }
  };

  const totalTarget = goals.reduce((sum, g) => sum + parseFloat(g.target || 0), 0);
  const totalSaved = goals.reduce((sum, g) => sum + parseFloat(g.current || 0), 0);
  const overallProgress = totalTarget > 0 ? (totalSaved / totalTarget) * 100 : 0;

  return (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-8 p-4 sm:p-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold bg-gradient-to-r from-emerald-600 to-teal-600 bg-clip-text text-transparent">
            Savings & Wealth Vault
          </h1>
          <p className="text-slate-500 mt-2">Track dedicated savings goals, emergency funds & asset targets</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="premium-btn flex items-center gap-2 px-6 py-3 shadow-lg"
        >
          <Plus size={20} /> New Savings Goal
        </button>
      </div>

      {/* Summary Banner */}
      <div className="glass-card p-5 sm:p-8 bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="text-emerald-100 text-sm font-medium mb-1 flex items-center gap-2">
              <PiggyBank size={18} /> Total Wealth Saved Across Goals
            </div>
            <div className="text-4xl sm:text-5xl font-extrabold tracking-tight">
              <CountUp value={totalSaved} />
              <span className="text-xl font-medium text-emerald-200 ml-3">/ {formatINR(totalTarget)} target</span>
            </div>
          </div>
          <div className="w-full md:w-64">
            <div className="flex justify-between text-xs text-emerald-100 font-bold mb-1.5">
              <span>Overall Savings Progress</span>
              <span>{overallProgress.toFixed(0)}%</span>
            </div>
            <div className="w-full bg-black/20 rounded-full h-3 overflow-hidden backdrop-blur-sm">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, overallProgress)}%` }}
                transition={{ duration: 1.2 }}
                className="h-full bg-white rounded-full shadow-lg"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Goals Grid */}
      {loading ? (
        <div className="glass-card p-12 text-center text-slate-500">Loading your savings vault...</div>
      ) : goals.length === 0 ? (
        <div className="glass-card p-12 text-center text-slate-500">
          <div className="text-5xl mb-3">🎯</div>
          <p className="text-lg font-bold text-slate-700">No Savings Goals Yet</p>
          <p className="text-sm text-slate-500 mt-1">Start by creating a goal like "Emergency Fund" or "New Vehicle"!</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {goals.map((goal, i) => {
            const isCompleted = goal.progress >= 100;

            return (
              <motion.div
                key={goal.id}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className={`glass-card p-6 flex flex-col justify-between border-2 ${
                  isCompleted ? 'border-emerald-400 bg-emerald-50/30' : 'border-slate-100'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <GoalJar icon={goal.icon || '🎯'} progress={goal.progress} rain={rainId === goal.id} done={isCompleted} />
                      <div>
                        <h3 className="font-bold text-slate-800 text-lg">{goal.name}</h3>
                        {goal.deadline && (
                          <div className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <Calendar size={12} /> Target: {new Date(goal.deadline).toLocaleDateString()}
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteGoalClick(goal)}
                      className="text-slate-400 hover:text-red-600 transition-colors p-2.5 -m-1 rounded-lg"
                      title="Delete Goal" aria-label={`Delete goal ${goal.name}`}
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>

                  <div className="space-y-1 mb-4">
                    <div className="text-2xl font-bold text-slate-800">
                      <CountUp value={parseFloat(goal.current)} />
                      <span className="text-sm font-normal text-slate-400 ml-2">/ {formatINR(goal.target)}</span>
                    </div>
                    <div className="flex justify-between text-xs font-semibold text-slate-500">
                      <span>{goal.progress.toFixed(0)}% Saved</span>
                      <span className="text-emerald-600">{goal.ai_prediction != null ? `${goal.ai_prediction}% On-track likelihood` : 'No deadline set'}</span>
                    </div>
                  </div>

                  <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden mb-4">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(100, goal.progress)}%` }}
                      transition={{ duration: 1 }}
                      className={`h-full rounded-full ${
                        isCompleted
                          ? 'bg-emerald-500'
                          : 'bg-gradient-to-r from-emerald-500 to-teal-500'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  {goal.ai_suggestion && (
                    <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-medium mb-4 flex items-start gap-2">
                      <Sparkles size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                      <span>{goal.ai_suggestion}</span>
                    </div>
                  )}

                  <button
                    onClick={() => setDepositGoalId(goal.id)}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-all flex items-center justify-center gap-2 shadow-sm"
                  >
                    <ArrowUpRight size={16} /> Deposit Funds
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      <NewGoalDialog open={showAddModal} onClose={() => setShowAddModal(false)} onSubmit={handleCreateGoal} icons={goalIcons} />
      <DepositDialog goal={goals.find((g) => g.id === depositGoalId) || null} onClose={() => setDepositGoalId(null)} onSubmit={handleDeposit} />

      {/* Custom UI Confirmation Modal for Goal Deletion */}
      <WhatIfPlanner goals={goals} />
      <AutopilotRules goals={goals} />

      <ConfirmModal
        isOpen={!!goalToDelete}
        title="Delete Savings Goal"
        message={
          goalToDelete
            ? `Are you sure you want to delete the "${goalToDelete.name}" savings goal (${formatINR(goalToDelete.current)} saved of ${formatINR(goalToDelete.target)})? This action cannot be undone.`
            : ''
        }
        confirmText="Delete Goal"
        cancelText="Cancel"
        confirmVariant="danger"
        loading={isDeleting}
        onConfirm={handleConfirmDeleteGoal}
        onClose={() => !isDeleting && setGoalToDelete(null)}
      />
    </motion.div>
  );
}