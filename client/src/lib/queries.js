import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../services/api.js';

// Every screen reads server data through these hooks, so one request is shared by every component that needs it,
// and one call to useRefreshMoney() updates the whole app after any change.
const get = (url, params) => () => api.get(url, params ? { params } : undefined).then((r) => r.data);
const POLL = 30_000;

export const keys = {
  summary: ['summary'], health: ['health'], expenses: ['expenses'], incomes: (all) => ['incomes', all ? 'all' : 'month'],
  budgets: ['budgets'], goals: ['goals'], categories: ['categories'], monthComparison: ['monthComparison'],
};

export const useSummary = (opts = {}) => useQuery({ queryKey: keys.summary, queryFn: get('/dashboard/summary'), refetchInterval: POLL, ...opts });
export const useHealth = (opts = {}) => useQuery({ queryKey: keys.health, queryFn: get('/dashboard/health'), refetchInterval: POLL, ...opts });
export const useExpenses = (opts = {}) => useQuery({ queryKey: keys.expenses, queryFn: get('/expenses'), refetchInterval: POLL, ...opts });
export const useIncomes = ({ all = false, ...opts } = {}) => useQuery({ queryKey: keys.incomes(all), queryFn: get('/incomes', all ? { all: 1 } : undefined), refetchInterval: POLL, ...opts });
export const useBudgets = (opts = {}) => useQuery({ queryKey: keys.budgets, queryFn: get('/budgets'), refetchInterval: POLL, ...opts });
export const useGoals = (opts = {}) => useQuery({ queryKey: keys.goals, queryFn: get('/goals'), refetchInterval: POLL, ...opts });
export const useCategories = (opts = {}) => useQuery({ queryKey: keys.categories, queryFn: get('/categories'), staleTime: 60_000, ...opts });

/** This month's individual expenses (filtered from the shared expense list). */
export const useMonthExpenses = () => {
  const q = useExpenses();
  const now = new Date(), y = now.getFullYear(), m = now.getMonth();
  return (q.data || []).filter((e) => { const d = new Date(e.date); return d.getFullYear() === y && d.getMonth() === m; });
};

/** Call after ANY change to money data (add / edit / delete / deposit / AI action): refreshes every screen. */
export function useRefreshMoney() {
  const qc = useQueryClient();
  return () => Promise.all(['summary', 'health', 'expenses', 'incomes', 'budgets', 'goals', 'monthComparison', 'dna', 'peer', 'ai', 'recurring', 'tax', 'autopilot'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
}
