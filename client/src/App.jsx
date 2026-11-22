import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import WelcomeOverlay from './components/WelcomeOverlay.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Budgets = lazy(() => import('./pages/Budgets.jsx'));
const Expenses = lazy(() => import('./pages/Expenses.jsx'));
const Income = lazy(() => import('./pages/Income.jsx'));
const Reports = lazy(() => import('./pages/Reports.jsx'));
const CategorySettings = lazy(() => import('./pages/CategorySettings.jsx'));
const Goals = lazy(() => import('./pages/Goals.jsx'));
const FinancialDNA = lazy(() => import('./pages/FinancialDNA.jsx'));
const PeerCheck = lazy(() => import('./pages/PeerCheck.jsx'));

export default function App() {
  const { user, loading, welcomeName, clearWelcome } = useAuth();
  if (loading) return <div className="p-8 text-center">Loading…</div>;
  if (!user) return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="*" element={<Navigate to="/login" />} />
    </Routes>
  );
  return (
    <>
    {welcomeName && <WelcomeOverlay name={welcomeName} onDone={clearWelcome} />}
    <Layout>
      <Suspense fallback={<div className="p-8 text-center text-slate-500">Loading…</div>}>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/budgets" element={<Budgets />} />
        <Route path="/expenses" element={<Expenses />} />
        <Route path="/income" element={<Income />} />
        <Route path="/goals" element={<Goals />} />
        <Route path="/financial-dna" element={<FinancialDNA />} />
        <Route path="/peer-check" element={<PeerCheck />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/categories" element={<CategorySettings />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
      </Suspense>
    </Layout>
    </>
  );
}