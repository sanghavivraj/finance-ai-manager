import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import usePurchaseWizard, { SIMULATION_LOADING_STEPS } from './usePurchaseWizard.js';
import { Check, Sparkles, X } from 'lucide-react';
import StepInput from './purchase/StepInput.jsx';
import StepCompare from './purchase/StepCompare.jsx';
import StepPlan from './purchase/StepPlan.jsx';
import FormulaModal from './purchase/FormulaModal.jsx';

/** Smart Purchase Checker: multi-step "can I afford this?" wizard. State lives in usePurchaseWizard; each step is its own component. */
export default function PurchaseAssistantModal({ isOpen, onClose }) {
  const w = usePurchaseWizard({ onClose });
  const { close, setShowFormulaModal, setWizardStep, showFormulaModal, simLoadingStepIndex, simResult, simulating, wizardStep } = w;
  const showFrictionModal = isOpen;

  return (
    <>
      {/* 7. Universal Multi-Step Interactive Purchase Assistant Modal */}
      <AnimatePresence>
        {showFrictionModal && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !simulating) {
                close();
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
                  onClick={() => !simulating && close()}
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


              <StepInput w={w} />
              <StepCompare w={w} />
              <StepPlan w={w} />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <FormulaModal open={showFormulaModal} onClose={() => setShowFormulaModal(false)} />
    </>
  );
}
