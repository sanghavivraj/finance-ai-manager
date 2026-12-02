import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { motion } from 'framer-motion';
import ClickableLogo from '../components/ClickableLogo.jsx';
import ThemeToggle from '../components/ThemeToggle.jsx';
import { Sparkles, Eye, EyeOff } from 'lucide-react';

export default function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await register(f.name, f.email, f.password);
      nav('/');
    } catch (err) {
      // Show the server's real reason (short password, email already used, ...)
      setError(err?.response?.data?.error || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-primary-50 via-white to-accent-50">
      <ThemeToggle className="absolute top-4 right-4" />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="glass-card w-full max-w-md p-8"
      >
        {/* Logo */}
        <div className="text-center mb-8">
          <ClickableLogo size={96} className="mx-auto mb-4" />
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-600 to-accent-600 bg-clip-text text-transparent">
            Create your account
          </h1>
          <p className="text-slate-500 mt-2 flex items-center justify-center gap-2">
            <Sparkles size={14} className="text-primary-500" />
            Join FinanceAI today
          </p>
        </div>

        {/* Error Message */}
        {error && (
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-600 text-sm"
          >
            {error}
          </motion.div>
        )}

        {/* Form */}
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="reg-name" className="text-sm font-medium text-slate-700 mb-1 block">Full Name</label>
            <input
              id="reg-name" autoComplete="name"
              className="input-premium"
              placeholder="Your name"
              value={f.name}
              onChange={e => setF({ ...f, name: e.target.value })}
              required
            />
          </div>

          <div>
            <label htmlFor="reg-email" className="text-sm font-medium text-slate-700 mb-1 block">Email</label>
            <input
              id="reg-email" autoComplete="email"
              className="input-premium"
              type="email"
              placeholder="your@email.com"
              value={f.email}
              onChange={e => setF({ ...f, email: e.target.value })}
              required
            />
          </div>

          <div>
            <label htmlFor="reg-password" className="text-sm font-medium text-slate-700 mb-1 block">Password</label>
            <div className="relative">
              <input
                id="reg-password" autoComplete="new-password" maxLength={128}
                className="input-premium pr-10"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={f.password}
                onChange={e => setF({ ...f, password: e.target.value })}
                required
                minLength={8}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 transition"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="premium-btn w-full py-3.5 text-base disabled:opacity-50"
          >
            {loading ? 'Creating account...' : 'Register'}
          </button>
        </form>

        {/* Footer */}
        <p className="text-center text-sm text-slate-600 mt-6">
          Have an account?{' '}
          <Link to="/login" className="text-primary-600 font-semibold hover:text-primary-700 transition">
            Sign in
          </Link>
        </p>
      </motion.div>
    </main>
  );
}