import { Link } from 'react-router-dom';
import { PiggyBank, Receipt, Wallet, Send } from 'lucide-react';

const steps = [
  { to: '/transactions?tab=income', icon: PiggyBank, title: 'Add your income', text: 'Your monthly salary or other income. Everything else is calculated from this.' },
  { to: '/transactions?tab=expenses', icon: Receipt, title: 'Log your first expense', text: 'Add one by hand, or just text it to the Telegram bot (e.g. "230 food").' },
  { to: '/budgets', icon: Wallet, title: 'Generate your budget', text: 'Once income is in, the AI suggests a budget for each category.' },
  { to: '/categories', icon: Send, title: 'Link Telegram (optional)', text: 'Create a link code in Settings, then send /link CODE to the bot.' },
];

export default function OnboardingChecklist() {
  return (
    <div className="glass-card p-6 rounded-3xl border border-primary-100">
      <h2 className="text-xl font-bold text-slate-800">Welcome! Let&apos;s set up your money dashboard</h2>
      <p className="text-sm text-slate-500 mt-1">
        You have no data yet, so the charts and health scores below are empty. Four quick steps:
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
        {steps.map((s, i) => (
          <Link key={s.to} to={s.to}
            className="flex gap-3 p-4 rounded-2xl bg-white/70 border border-slate-100 hover:border-primary-300 transition">
            <div className="shrink-0 w-10 h-10 rounded-xl bg-primary-50 text-primary-600 flex items-center justify-center">
              <s.icon size={20} />
            </div>
            <div>
              <div className="font-semibold text-slate-800 text-sm">{i + 1}. {s.title}</div>
              <div className="text-xs text-slate-500 mt-0.5">{s.text}</div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
