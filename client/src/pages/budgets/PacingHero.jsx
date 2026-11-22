// The two top cards: safe-to-spend pool and the burn-rate speedometer.
import React from 'react';
import { motion } from 'framer-motion';
import { Clock, Edit3, Gauge, ShieldCheck, TrendingUp, Zap } from 'lucide-react';
import { formatINR } from '../../utils/currency.js';

export default function PacingHero({ openRecalibrateModal, pacingMetrics }) {
  return (
    <>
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
    </>
  );
}
