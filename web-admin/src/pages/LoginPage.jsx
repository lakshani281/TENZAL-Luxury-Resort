import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/common/Toast';
import { Eye, EyeOff, Lock } from 'lucide-react';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const toastContext = useToast();
  const addToast = toastContext?.addToast || toastContext?.showToast || (() => {});

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const from = location.state?.from?.pathname || '/';
  const searchParams = new URLSearchParams(location.search);
  const sessionExpired = searchParams.get('expired') === 'true';
  const accountDeactivated = searchParams.get('deactivated') === 'true';
  const passwordReset = searchParams.get('reset') === 'true';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!email.trim() || !password) {
      setErrorMessage('Please provide both your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await login(email.trim(), password, { rememberMe });
      addToast(`Welcome back, ${user.name}! Signed in as ${user.role}.`, 'success');
      navigate(from, { replace: true });
    } catch (err) {
      const msg = err.message || 'Invalid email or password.';
      setErrorMessage(msg);
      addToast(msg, 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f8f8f6] font-sans text-gray-800">
      {/* Left Brand & Visual Atmosphere Column */}
      <div className="relative lg:w-1/2 min-h-[260px] lg:min-h-screen bg-[#112a31] text-white flex flex-col justify-between p-8 sm:p-12 lg:p-16 overflow-hidden">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-45 mix-blend-luminosity scale-105"
          style={{
            backgroundImage: `url('https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=1600&q=80')`,
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0e242a] via-[#112a31]/80 to-transparent" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl border border-teal-400/40 flex items-center justify-center bg-teal-950/60 text-teal-300 shadow-inner backdrop-blur-xs">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
              <polygon points="12 2 2 12 12 22 22 12" />
              <line x1="8" y1="9" x2="16" y2="9" />
              <line x1="12" y1="9" x2="12" y2="15" />
            </svg>
          </div>
          <div>
            <h1 className="font-serif tracking-widest text-white text-lg font-bold uppercase leading-none">
              TENZAL
            </h1>
            <p className="text-[10px] tracking-widest text-teal-200/70 uppercase mt-0.5">
              LUXURY BOUTIQUE RESORT
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-md my-auto py-8 lg:py-0">
          <h2 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold leading-tight tracking-tight text-white">
            Welcome to TENZAL
          </h2>
          <p className="text-teal-100/90 text-lg mt-3 font-light">
            Your Resort Management Workspace
          </p>
          <div className="mt-6 flex items-center gap-3">
            <span className="w-8 h-px bg-teal-400/60"></span>
            <span className="text-[11px] tracking-widest uppercase text-teal-200/80 font-medium">
              HAPUTALE · SRI LANKA
            </span>
          </div>
        </div>

        <div className="relative z-10 text-xs text-teal-200/60">
          TENZAL Luxury Boutique Resort · Management Portal
        </div>
      </div>

      {/* Right Login Form Column */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <span className="text-xs font-semibold tracking-widest uppercase text-[#275965] block">
              STAFF PORTAL
            </span>
            <h2 className="font-serif text-3xl font-bold text-gray-900 mt-1">
              Admin Sign In
            </h2>
            <p className="text-sm text-gray-600 mt-2">
              Welcome back. Please enter your authorized staff credentials.
            </p>
          </div>

          {passwordReset && !errorMessage && (
            <div role="status" className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0"></span>
              <p className="leading-relaxed">
                Your password has been reset. Please sign in with your new password.
              </p>
            </div>
          )}

          {accountDeactivated && !errorMessage && (
            <div role="alert" className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-800 text-sm flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-rose-500 mt-1.5 shrink-0"></span>
              <p className="leading-relaxed">
                Your account has been deactivated. Please contact resort management for assistance.
              </p>
            </div>
          )}

          {sessionExpired && !accountDeactivated && !errorMessage && (
            <div role="alert" className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200/80 text-amber-800 text-sm flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-amber-500 mt-1.5 shrink-0"></span>
              <p className="leading-relaxed">
                Your previous session has expired or was invalidated. Please sign in again.
              </p>
            </div>
          )}

          {errorMessage && (
            <div role="alert" className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-700 text-sm flex items-start gap-3">
              <span className="w-2 h-2 rounded-full bg-rose-500 mt-1.5 shrink-0"></span>
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-2">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@tenzal.com"
                autoComplete="email"
                required
                className="w-full px-4 py-3 bg-white text-sm text-gray-800 placeholder-gray-500 rounded-xl border border-gray-200 shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965] transition-all"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className="w-full pl-4 pr-11 py-3 bg-white text-sm text-gray-800 placeholder-gray-500 rounded-xl border border-gray-200 shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 p-1 cursor-pointer"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label htmlFor="login-remember" className="flex items-center gap-2 text-gray-600 cursor-pointer select-none">
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded-md border-gray-300 text-[#275965] focus:ring-[#275965]"
                />
                <span>Keep me signed in on this device</span>
              </label>

              <Link
                to="/forgot-password"
                className="font-medium text-[#275965] hover:text-[#1c4049] hover:underline"
              >
                Forgot password?
              </Link>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full mt-2 py-3 px-6 bg-[#275965] hover:bg-[#1e4852] active:bg-[#163840] text-white font-medium text-sm rounded-xl shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          <div className="mt-8 p-4 rounded-2xl bg-gray-100/80 border border-gray-200/80 text-xs text-gray-600">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-[#275965] mt-0.5 shrink-0" />
              <p className="leading-relaxed">
                Restricted to authorized TENZAL Luxury Resort staff and administrators. Resort guests should sign in through the TENZAL mobile application.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
