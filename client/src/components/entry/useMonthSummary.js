import { useSummary } from '../../lib/queries.js';

// This month's numbers (income, money left, spend + budget per category) so a form can preview its own effect.
// Reads the shared cache: no extra request when the dashboard already loaded it.
export default function useMonthSummary() {
  return useSummary().data || null;
}

export const isThisMonth = (dateStr) => {
  const d = new Date(dateStr), n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth();
};
