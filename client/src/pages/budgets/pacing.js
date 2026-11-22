// Pure calculation helpers for the Budgets page (no React, easy to unit test).
import { formatINR } from '../../utils/currency.js';

/** Burn-rate, pacing and zero-guilt-pool metrics for the current month. */
export function computePacingMetrics(budgets, today = new Date()) {
    const currentDay = today.getDate();
    const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
    const daysRemaining = Math.max(1, daysInMonth - currentDay + 1);
    const monthProgressPercent = Math.min(100, Math.round((currentDay / daysInMonth) * 100));

    // Savings & Investments are wealth-building transfers, not "burn". Pacing,
    // ceiling and runway use living expenses only (same basis as the Dashboard).
    const isAsset = (b) => ['savings', 'investments'].includes((b.category_name || '').toLowerCase());
    const totalAllocated = budgets.reduce((sum, b) => sum + parseFloat(b.amount || 0), 0);
    const totalBudget = budgets.filter((b) => !isAsset(b)).reduce((sum, b) => sum + parseFloat(b.amount || 0), 0);
    const totalSpent = budgets.filter((b) => !isAsset(b)).reduce((sum, b) => sum + parseFloat(b.spent || 0), 0);
    const remainingBudget = Math.max(0, totalBudget - totalSpent);
    const budgetUsagePercent = totalBudget > 0 ? (totalSpent / totalBudget) * 100 : 0;

    // Daily & Weekly velocities
    const currentDailyBurn = currentDay > 0 ? totalSpent / currentDay : 0;
    const safeDailyVelocity = daysRemaining > 0 ? remainingBudget / daysRemaining : 0;
    const safeWeeklyVelocity = safeDailyVelocity * 7;

    // 💎 ZERO-GUILT POOL CALCULATION
    // Total discretionary allocation minus discretionary spending so far
    const committedBills = budgets
      .filter((b) => b.category_name === 'Bills')
      .reduce((sum, b) => sum + parseFloat(b.amount || 0), 0);

    const committedSavings = budgets
      .filter((b) => ['Savings', 'Investments'].includes(b.category_name))
      .reduce((sum, b) => sum + parseFloat(b.amount || 0), 0);

    const discretionaryLimit = Math.max(0, totalBudget - committedBills); // totalBudget already excludes savings
    const discretionarySpent = budgets
      .filter((b) => !['Bills', 'Savings', 'Investments'].includes(b.category_name))
      .reduce((sum, b) => sum + parseFloat(b.spent || 0), 0);

    const zeroGuiltPool = Math.max(0, discretionaryLimit - discretionarySpent);
    const zeroGuiltDailyVelocity = daysRemaining > 0 ? zeroGuiltPool / daysRemaining : 0;
    const zeroGuiltUsagePercent = discretionaryLimit > 0 ? Math.min(100, Math.round((discretionarySpent / discretionaryLimit) * 100)) : 0;

    // Burn rate ratio
    const burnRatio = monthProgressPercent > 0 ? budgetUsagePercent / monthProgressPercent : 1;

    let burnStatus = {
      label: 'Optimal Pacing',
      color: 'emerald',
      badgeClass: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
      dotClass: 'bg-emerald-400',
      description: `Pacing safely at ${burnRatio.toFixed(1)}x benchmark`,
      severity: 'safe',
    };

    if (totalBudget === 0) {
      burnStatus = {
        label: 'No budget set',
        color: 'slate',
        badgeClass: 'bg-slate-500/15 border-slate-500/30 text-slate-300',
        dotClass: 'bg-slate-400',
        description: 'Add income and generate a budget to see pacing',
        severity: 'safe',
      };
    } else if (burnRatio > 1.35 || (totalBudget > 0 && totalSpent > totalBudget)) {
      burnStatus = {
        label: 'Critical Runway Burn',
        color: 'rose',
        badgeClass: 'bg-rose-500/15 border-rose-500/30 text-rose-300',
        dotClass: 'bg-rose-400',
        description: `Consuming budget ${burnRatio.toFixed(1)}x faster than calendar days`,
        severity: 'critical',
      };
    } else if (burnRatio > 1.1) {
      burnStatus = {
        label: 'Elevated Velocity',
        color: 'amber',
        badgeClass: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
        dotClass: 'bg-amber-400',
        description: `Spending velocity is ${burnRatio.toFixed(1)}x of target pace`,
        severity: 'warning',
      };
    } else if (burnRatio >= 0.85) {
      burnStatus = {
        label: 'Balanced Pace',
        color: 'teal',
        badgeClass: 'bg-teal-500/15 border-teal-500/30 text-teal-300',
        dotClass: 'bg-teal-400',
        description: `Spending aligned with calendar (Day ${currentDay}/${daysInMonth})`,
        severity: 'balanced',
      };
    }

    return {
      currentDay,
      daysInMonth,
      daysRemaining,
      monthProgressPercent,
      totalBudget,
      totalAllocated,
      totalSpent,
      remainingBudget,
      budgetUsagePercent,
      currentDailyBurn,
      safeDailyVelocity,
      safeWeeklyVelocity,
      burnRatio,
      burnStatus,
      // Zero-guilt pool metrics
      committedBills,
      committedSavings,
      discretionaryLimit,
      discretionarySpent,
      zeroGuiltPool,
      zeroGuiltDailyVelocity,
      zeroGuiltUsagePercent,
    };
}

/** Timeline-based evaluation of a simulated purchase. */
export function computePurchaseMetrics(simResult, targetMonths) {
    if (!simResult || !simResult.amount) return null;
    const price = parseFloat(simResult.amount || 0);
    const months = parseFloat(targetMonths || 1);
    const isSplit = months > 1;
    const monthlyCost = isSplit ? Math.round(price / months) : price;
    const weeklyCost = Math.round(monthlyCost / 4.3);
    const zeroGuiltPool = parseFloat(simResult.zeroGuiltPool || 0);

    // Remaining safe pool after monthly allocation
    const remainingPool = zeroGuiltPool - monthlyCost;
    const poolImpactPercent = zeroGuiltPool > 0 ? Math.round((monthlyCost / zeroGuiltPool) * 100) : 100;

    // Strict Programmatic Score calculation for chosen timeline
    let score = 1;
    let severity = 'safe';
    let verdict = isSplit ? '100% Safe Goal Pace' : '100% Safe to Buy: Guilt-Free';
    let statusBadge = isSplit ? 'Safe Monthly Flow' : 'Guilt-Free';

    if (zeroGuiltPool <= 0 || monthlyCost > zeroGuiltPool) {
      const overextensionRatio = zeroGuiltPool > 0 ? (monthlyCost / zeroGuiltPool) : (monthlyCost / 1000);
      const hazardScore = Math.round(15 / Math.max(1, overextensionRatio));
      score = Math.max(1, Math.min(15, hazardScore));
      severity = 'critical';
      verdict = isSplit ? 'Exceeds Safe Monthly Buffer' : 'Major Budget Hazard: Exceeds Safe Money';
      statusBadge = 'Severe Overextension';
    } else {
      const poolRemainingRatio = (zeroGuiltPool - monthlyCost) / zeroGuiltPool;
      const computedScore = Math.round(16 + poolRemainingRatio * 82);
      score = Math.max(16, Math.min(99, computedScore));

      if (score >= 70) {
        severity = 'safe';
        verdict = isSplit ? '100% Safe Goal Pace' : '100% Safe to Buy: Guilt-Free';
        statusBadge = isSplit ? 'Safe Monthly Flow' : 'Guilt-Free';
      } else if (score >= 40) {
        severity = 'balanced';
        verdict = isSplit ? 'Comfortable Monthly Pace' : 'Moderate Spend: Looks Good';
        statusBadge = 'Balanced Margin';
      } else {
        severity = 'warning';
        verdict = 'Tight Monthly Margin';
        statusBadge = 'Tight Cashflow';
      }
    }

    // Safety cushion days used (based on daily safe velocity)
    const safeDailyVelocity = simResult.safeDailyVelocity > 0 ? simResult.safeDailyVelocity : (zeroGuiltPool / 30 || 100);
    const cushionDays = parseFloat((monthlyCost / safeDailyVelocity).toFixed(1));

    // Savings timeline impact
    const savingsTimelineWeeks = isSplit
      ? Math.round(months * 4.3)
      : (simResult.savingsDelayWeeks || Math.max(0.5, parseFloat(((price / (simResult.monthlySavingsRate || 3000)) * 4.3).toFixed(1))));
    const savingsTimelineMonths = isSplit
      ? months
      : (simResult.savingsDelayMonths || Math.max(0.1, parseFloat((price / (simResult.monthlySavingsRate || 3000)).toFixed(1))));

    // Dynamic shortfall and category sacrifice adjustments based on live timeline
    const shortfall = Math.max(0, monthlyCost - zeroGuiltPool);
    let categoryCuts = [];
    if (shortfall > 0 && Array.isArray(simResult.categoryCuts) && simResult.categoryCuts.length > 0) {
      let remainingShortfall = shortfall;
      for (const cut of simResult.categoryCuts) {
        if (remainingShortfall <= 0) break;
        const scaledCut = Math.min(cut.cutAmount, remainingShortfall);
        if (scaledCut > 50) {
          categoryCuts.push({
            category: cut.category,
            currentBudget: cut.currentBudget,
            cutAmount: Math.round(scaledCut),
            newBudget: Math.round(cut.currentBudget - scaledCut),
            percentCut: Math.round((scaledCut / cut.currentBudget) * 100),
          });
          remainingShortfall -= scaledCut;
        }
      }
    } else if (shortfall > 0 && Array.isArray(simResult.activeCategories) && simResult.activeCategories.length > 0) {
      let remainingShortfall = shortfall;
      for (const cat of simResult.activeCategories) {
        if (remainingShortfall <= 0) break;
        const maxCut = (cat.amount || 0) * 0.5;
        const scaledCut = Math.min(maxCut, remainingShortfall);
        if (scaledCut > 100) {
          categoryCuts.push({
            category: cat.name,
            currentBudget: Math.round(cat.amount),
            cutAmount: Math.round(scaledCut),
            newBudget: Math.round(cat.amount - scaledCut),
            percentCut: Math.round((scaledCut / cat.amount) * 100),
          });
          remainingShortfall -= scaledCut;
        }
      }
    }

    // Unified Single Target Monthly Savings Goal & Gentle Adjustment (Realistic, non-punitive)
    const gentleTip = isSplit
      ? `Save ${formatINR(monthlyCost)}/mo (≈ ${formatINR(weeklyCost)}/wk) across ${months} months by gently pacing non-essential discretionary spending.`
      : `Allocate ${formatINR(monthlyCost)} upfront from your safe buffer without compromising your core living cushion.`;

    return {
      price,
      months,
      isSplit,
      monthlyCost,
      weeklyCost,
      remainingPool,
      poolImpactPercent,
      score,
      severity,
      verdict,
      statusBadge,
      cushionDays,
      savingsTimelineWeeks,
      savingsTimelineMonths,
      shortfall,
      categoryCuts,
      gentleTip,
    };
}
