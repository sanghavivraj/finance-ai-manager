import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

/** Sun/moon switch. `variant="row"` renders a full-width labelled row (used in menus). */
export default function ThemeToggle({ variant = 'icon', className = '' }) {
  const { isDark, toggle } = useTheme();
  const Icon = isDark ? Sun : Moon;
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  if (variant === 'row') {
    return (
      <button onClick={toggle} role="menuitem"
        className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 ${className}`}>
        <Icon size={20} />
        {isDark ? 'Light mode' : 'Dark mode'}
      </button>
    );
  }
  return (
    <button onClick={toggle} aria-label={label} title={label}
      className={`p-2.5 rounded-xl text-slate-600 hover:bg-slate-100 transition ${className}`}>
      <Icon size={18} />
    </button>
  );
}
