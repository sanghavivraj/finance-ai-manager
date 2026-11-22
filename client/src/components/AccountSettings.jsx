import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { LogOut, Bell, Repeat } from 'lucide-react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { formatINR } from '../utils/currency.js';

// Telegram alerts switch, "sign out everywhere", and the repeating payments we found.
export default function AccountSettings() {
  const { user, setUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const recurring = useQuery({ queryKey: ['recurring'], queryFn: () => api.get('/ai/recurring').then((r) => r.data), staleTime: 60_000 });

  const alertsOn = user?.telegram_alerts !== false;
  const toggleAlerts = async () => {
    setBusy(true);
    try {
      await api.put('/auth/preferences', { telegram_alerts: !alertsOn });
      setUser({ ...user, telegram_alerts: !alertsOn });
      toast.success(!alertsOn ? 'Telegram alerts are on' : 'Telegram alerts are off');
    } catch { toast.error('Could not change that setting'); }
    finally { setBusy(false); }
  };

  const signOutEverywhere = async () => {
    setBusy(true);
    try {
      const { data } = await api.post('/auth/logout-all');
      localStorage.setItem('token', data.token);          // this device stays signed in, every other one is signed out
      toast.success('Signed out of all other devices');
    } catch { toast.error('Could not sign out other devices'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <section className="glass-card p-6" aria-labelledby="alerts-h">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Bell size={20} className="mt-0.5 text-primary-600" />
            <div>
              <h2 id="alerts-h" className="text-xl font-bold text-slate-800">Telegram alerts</h2>
              <p className="text-sm text-slate-600 mt-1">A warning when a budget reaches 80% and 100%, a note on an unusually big spending day, and a Sunday summary. Needs a linked Telegram account. Sent between 8am and 10pm only.</p>
            </div>
          </div>
          <label className="relative shrink-0 cursor-pointer" htmlFor="alerts-switch">
            <input id="alerts-switch" type="checkbox" role="switch" className="sr-only peer" checked={alertsOn} onChange={toggleAlerts} disabled={busy} />
            <span aria-hidden="true" className="block w-12 h-7 rounded-full bg-slate-300 peer-checked:bg-teal-600 transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-6 after:h-6 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500" />
            <span className="sr-only">Telegram alerts</span>
          </label>
        </div>
      </section>

      <section className="glass-card p-6" aria-labelledby="rec-h">
        <div className="flex items-start gap-3">
          <Repeat size={20} className="mt-0.5 text-primary-600" />
          <div className="flex-1 min-w-0">
            <h2 id="rec-h" className="text-xl font-bold text-slate-800">Repeating payments</h2>
            <p className="text-sm text-slate-600 mt-1">Found automatically: same place, similar amount, regular gaps.</p>
            {recurring.isLoading ? <p className="text-sm text-slate-500 mt-3">Looking…</p>
              : (recurring.data || []).length === 0 ? <p className="text-sm text-slate-500 mt-3">Nothing repeating yet. It needs 3 payments to the same place.</p>
                : (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {recurring.data.map((r) => (
                      <li key={r.merchant} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                        <div className="min-w-0"><div className="font-semibold text-slate-800 truncate">{r.merchant}</div><div className="text-xs text-slate-500">Every {r.every}, next around {r.nextExpected}</div></div>
                        <div className="text-right shrink-0"><div className="font-bold text-slate-800">{formatINR(r.amount)}</div><div className="text-xs text-slate-500">{formatINR(r.perYear)} a year</div></div>
                      </li>
                    ))}
                  </ul>
                )}
          </div>
        </div>
      </section>

      <section className="glass-card p-6" aria-labelledby="sec-h">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <LogOut size={20} className="mt-0.5 text-primary-600" />
            <div>
              <h2 id="sec-h" className="text-xl font-bold text-slate-800">Account security</h2>
              <p className="text-sm text-slate-600 mt-1">Lost a phone, or used a shared computer? Sign out of every other device. This one stays signed in.</p>
            </div>
          </div>
          <button onClick={signOutEverywhere} disabled={busy} className="btn-secondary px-4 py-2.5 text-sm">Sign out other devices</button>
        </div>
      </section>
    </div>
  );
}
