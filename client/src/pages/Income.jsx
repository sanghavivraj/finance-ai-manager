import { useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import api from '../services/api.js';
import { useIncomes, useRefreshMoney } from '../lib/queries.js';
import { TrendingUp, Plus, Sparkles, Edit2, Trash2 } from 'lucide-react';
import { formatINR } from '../utils/currency.js';
import toast from 'react-hot-toast';
import ConfirmModal from '../components/ConfirmModal.jsx';
import EntryModal from '../components/entry/EntryModal.jsx';
import IncomeEntryForm from '../components/IncomeEntryForm.jsx';

export default function Income({ embedded = false }) {
  const { data: incomes = [] } = useIncomes();
  const refresh = useRefreshMoney();
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [incomeToDelete, setIncomeToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const loadIncomes = () => refresh();

  const triggerCelebration = (amount) => {
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#8b5cf6', '#14b8a6', '#f59e0b', '#10b981'],
    });
    setTimeout(() => {
      confetti({
        particleCount: 50,
        angle: 60,
        spread: 55,
        origin: { x: 0 },
        colors: ['#ec4899', '#3b82f6', '#8b5cf6']
      });
    }, 300);
    setTimeout(() => {
      confetti({
        particleCount: 50,
        angle: 120,
        spread: 55,
        origin: { x: 1 },
        colors: ['#f59e0b', '#10b981', '#ef4444']
      });
    }, 600);
  };

  const handleEdit = (income) => {
    setEditingId(income.id);
    setShowForm(true);
  };

  const handleDeleteClick = (income) => {
    setIncomeToDelete(income);
  };

  const handleConfirmDelete = async () => {
    if (!incomeToDelete) return;
    setIsDeleting(true);
    try {
      await api.delete(`/incomes/${incomeToDelete.id}`);
      toast.success('Income deleted successfully');
      setIncomeToDelete(null);
      loadIncomes();
    } catch (err) {
      toast.error('Failed to delete income');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCancel = () => {
    setEditingId(null);
    setShowForm(false);
  };

  const totalIncome = incomes.reduce((sum, inc) => sum + parseFloat(inc.amount), 0);

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }} 
      animate={{ opacity: 1, y: 0 }} 
      className={embedded ? 'space-y-8' : 'space-y-8 p-4 sm:p-8'}
    >
      {/* Hero Section */}
      <motion.div 
        initial={{ scale: 0.95 }}
        animate={{ scale: 1 }}
        className="glass-card p-5 sm:p-8 bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-emerald-100 text-sm font-medium mb-1">
              Total Income
            </h1>
            <motion.div 
              key={totalIncome}
              initial={{ scale: 0.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="text-5xl md:text-6xl font-bold"
            >
              {formatINR(totalIncome)}
            </motion.div>
            <motion.p className="text-emerald-100 mt-2 flex items-center gap-2">
              <Sparkles size={16} />
              {incomes.length} income source{incomes.length !== 1 ? 's' : ''} this month
            </motion.p>
          </div>
          <motion.div 
            whileHover={{ rotate: 360 }}
            className="w-20 h-20 rounded-3xl bg-white/20 backdrop-blur-sm flex items-center justify-center"
          >
            <TrendingUp size={40} />
          </motion.div>
        </div>
      </motion.div>

      {/* Add/Edit Income Button */}
      <motion.button
        whileHover={{ scale: 1.05 }}
        whileTap={{ scale: 0.95 }}
        onClick={() => {
          handleCancel();
          setShowForm(true);
        }}
        className="premium-btn flex items-center gap-2 px-6 py-3 shadow-lg"
      >
        <Plus size={20} />
        {editingId ? 'Edit Income' : 'Add Income'}
      </motion.button>

      {/* Add / Edit Income dialog */}
      <EntryModal open={showForm} onClose={handleCancel} labelledBy="inc-title">
        <IncomeEntryForm
          editing={editingId ? incomes.find((i) => i.id === editingId) : null}
          onClose={handleCancel}
          onDone={({ created, amount }) => { if (created) triggerCelebration(amount); handleCancel(); loadIncomes(); }}
        />
      </EntryModal>

      {/* Income List */}
      <div className="space-y-3">
        <h3 className="text-lg font-bold text-slate-800">Income History</h3>
        {incomes.length === 0 ? (
          <div className="glass-card p-8 text-center text-slate-500">
            <div className="text-4xl mb-3">💸</div>
            <div className="font-medium">No income added yet</div>
          </div>
        ) : (
          incomes.map((inc, i) => (
            <motion.div
              key={inc.id}
              initial={{ x: -20, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ delay: i * 0.05 }}
              className="glass-card p-4 sm:p-6 flex flex-wrap items-center justify-between gap-3 hover:shadow-md"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-600">
                  <TrendingUp size={24} />
                </div>
                <div>
                  <div className="font-semibold text-slate-800">{inc.source}</div>
                  <div className="text-sm text-slate-500">
                    {new Date(inc.date).toLocaleDateString('en-IN')}
                    {inc.auto_carried && (
                      <span className="ml-2 px-2 py-0.5 bg-sky-100 text-sky-700 text-xs rounded-full" title="Copied from last month. Edit or delete it if it changed.">
                        Carried over
                      </span>
                    )}
                    {inc.is_salary && (
                      <span className="ml-2 px-2 py-0.5 bg-emerald-100 text-emerald-700 text-xs rounded-full">
                        Salary
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 sm:gap-4">
                <div className="text-xl sm:text-2xl font-bold text-emerald-600">
                  {formatINR(parseFloat(inc.amount))}
                </div>
                <button 
                  onClick={() => handleEdit(inc)}
                  aria-label={`Edit ${inc.source}`}
                  className="p-2.5 rounded-xl text-slate-400 hover:text-primary-600 hover:bg-primary-50 transition-all"
                >
                  <Edit2 size={18} />
                </button>
                <button 
                  onClick={() => handleDeleteClick(inc)}
                  aria-label={`Delete ${inc.source}`}
                  className="p-2.5 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-all"
                >
                  <Trash2 size={18} />
                </button>
              </div>
            </motion.div>
          ))
        )}
      </div>

      {/* Custom UI Confirmation Modal for Income Deletion */}
      <ConfirmModal
        isOpen={!!incomeToDelete}
        title="Delete Income Entry"
        message={
          incomeToDelete
            ? `Are you sure you want to delete "${incomeToDelete.source || 'this income'}" of ${formatINR(parseFloat(incomeToDelete.amount || 0))}? This will update your calculated budget balances.`
            : ''
        }
        confirmText="Delete Income"
        cancelText="Cancel"
        confirmVariant="danger"
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !isDeleting && setIncomeToDelete(null)}
      />
    </motion.div>
  );
}