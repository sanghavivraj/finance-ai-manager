import { formatINR } from '../utils/currency.js';

// One-line "will my money last?" summary shared by the Flow and Pump charts.
export default function PaceStatus({ left, spentTotal, overNames = [] }) {
  const now = new Date();
  const day = now.getDate(), daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const burn = day > 0 ? spentTotal / day : 0;
  const daysLeft = burn > 0 ? left / burn : Infinity;
  const short = daysInMonth - day - daysLeft;
  const text = left <= 0
    ? "Tank is empty. Spending has used all of this month's income."
    : short > 0.5
      ? `At this pace your money lasts ${Math.floor(daysLeft)} more days, about ${Math.ceil(short)} days short of month end.${overNames.length ? ` Over budget: ${overNames.join(', ')}.` : ''}`
      : `You're on track: ${formatINR(left)} left, enough for the rest of the month at this pace.`;
  const tone = left <= 0 || short > 0.5 ? 'text-rose-600 bg-rose-50' : 'text-emerald-700 bg-emerald-50';
  return <div className={`mt-2 px-3.5 py-2.5 rounded-xl text-sm font-semibold ${tone}`} aria-live="polite">⛽ {text}</div>;
}
