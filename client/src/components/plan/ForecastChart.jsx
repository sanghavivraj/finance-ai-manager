import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from 'recharts';
import { formatINR } from '../../utils/currency.js';

// series: [{ label|month, baseline|pot, withPlan|afterPurchase, goalSaved }]
export default function ForecastChart({ series, hasPurchase, hasGoal, height = 240 }) {
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const data = series.map((s) => ({ name: s.label ?? s.month, pot: s.baseline ?? s.pot, after: s.withPlan ?? s.afterPurchase, goal: s.goalSaved }));
  const grid = dark ? '#33332f' : '#e2e1dc', ink = dark ? '#c3c2b7' : '#5d5c57';
  const short = (v) => (Math.abs(v) >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : Math.abs(v) >= 1000 ? `₹${Math.round(v / 1000)}k` : `₹${v}`);
  return (
    <div style={{ width: '100%', height }} role="img" aria-label="Savings forecast for the next 12 months">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={{ fill: ink, fontSize: 11 }} tickLine={false} axisLine={{ stroke: grid }} />
          <YAxis tickFormatter={short} tick={{ fill: ink, fontSize: 11 }} tickLine={false} axisLine={false} width={52} />
          <Tooltip formatter={(v) => formatINR(v)} contentStyle={{ background: dark ? '#1a1a19' : '#fff', border: `1px solid ${grid}`, borderRadius: 12, color: dark ? '#f0efec' : '#161615' }} />
          <Legend wrapperStyle={{ fontSize: 12, color: ink }} />
          <Line type="monotone" dataKey="pot" name="Money you keep" stroke="#6250d6" strokeWidth={2} dot={false} />
          {hasPurchase && <Line type="monotone" dataKey="after" name="After the purchase" stroke="#d95926" strokeWidth={2} dot={false} strokeDasharray="6 4" />}
          {hasGoal && <Line type="monotone" dataKey="goal" name="Goal savings" stroke="#0f9f8f" strokeWidth={2} dot={false} />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
