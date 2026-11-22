import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, Wallet, Receipt, PiggyBank, MoreHorizontal, Target, Dna, Users, BarChart3, Settings, LogOut, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const items = [
  { to: '/', icon: LayoutDashboard, label: 'Home' },
  { to: '/budgets', icon: Wallet, label: 'Budgets' },
  { to: '/expenses', icon: Receipt, label: 'Expenses' },
  { to: '/income', icon: PiggyBank, label: 'Income' },
];

const moreItems = [
  { to: '/goals', icon: Target, label: 'Savings Vault' },
  { to: '/financial-dna', icon: Dna, label: 'Financial DNA' },
  { to: '/peer-check', icon: Users, label: 'Peer Check' },
  { to: '/reports', icon: BarChart3, label: 'Reports' },
  { to: '/categories', icon: Settings, label: 'Settings & Telegram' },
];

export default function MobileNav() {
  const [open, setOpen] = useState(false);
  const { logout } = useAuth();
  const { pathname } = useLocation();

  useEffect(() => { setOpen(false); }, [pathname]);

  const moreActive = moreItems.some(i => pathname.startsWith(i.to));

  return (
    <>
      {open && (
        <div className="lg:hidden fixed inset-0 z-40 bg-black/30" onClick={() => setOpen(false)}>
          <div
            className="absolute bottom-16 inset-x-3 bg-white rounded-2xl shadow-xl p-2"
            onClick={e => e.stopPropagation()}
            role="menu"
          >
            {moreItems.map(i => (
              <NavLink
                key={i.to}
                to={i.to}
                role="menuitem"
                className={({ isActive }) =>
                  `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                    isActive ? 'bg-primary-50 text-primary-600' : 'text-slate-700'
                  }`}
              >
                <i.icon size={20} />
                {i.label}
              </NavLink>
            ))}
            <ThemeToggle variant="row" />
            <button
              role="menuitem"
              onClick={logout}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-red-600"
            >
              <LogOut size={20} />
              Logout
            </button>
          </div>
        </div>
      )}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 flex justify-around py-2 z-50">
        {items.map(i => (
          <NavLink key={i.to} to={i.to} end={i.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 px-3 py-1 text-xs ${
                isActive ? 'text-primary-600' : 'text-slate-500'
              }`}>
            <i.icon size={20} />
            <span>{i.label}</span>
          </NavLink>
        ))}
        <button
          onClick={() => setOpen(o => !o)}
          aria-label="More menu"
          aria-expanded={open}
          className={`flex flex-col items-center gap-0.5 px-3 py-1 text-xs ${
            open || moreActive ? 'text-primary-600' : 'text-slate-500'
          }`}
        >
          {open ? <X size={20} /> : <MoreHorizontal size={20} />}
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
