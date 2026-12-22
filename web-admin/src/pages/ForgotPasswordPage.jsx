import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, CheckCircle2 } from 'lucide-react';
import authApi from '../api/authApi';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setSubmittedMessage('');

    const clean = email.trim();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authApi.forgotPassword(clean);
      setSubmittedMessage(
        res?.message ||
          'If an active account matches that email address, password reset instructions have been sent.'
      );
    } catch (err) {
      setErrorMessage(err.message || 'Unable to process password reset request right now.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f8f8f6] p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-gray-200 shadow-xs p-8">
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#275965] hover:underline mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </Link>

        <div className="w-12 h-12 rounded-2xl bg-[#275965]/10 text-[#275965] flex items-center justify-center mb-4">
          <Mail className="w-6 h-6" />
        </div>

        <h1 className="font-serif text-2xl font-bold text-gray-900">Reset Your Password</h1>
        <p className="text-sm text-gray-600 mt-1.5">
          Enter your staff email address to receive single-use password reset instructions.
        </p>

        {submittedMessage ? (
          <div className="mt-6 space-y-4">
            <div role="status" className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-600" />
              <p className="leading-relaxed">{submittedMessage}</p>
            </div>
            <Link
              to="/reset-password"
              className="block w-full text-center py-2.5 px-4 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl"
            >
              I Have a Reset Token
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {errorMessage && (
              <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
                {errorMessage}
              </div>
            )}

            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-2">
                Email Address
              </label>
              <input
                id="forgot-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@tenzal.com"
                autoComplete="email"
                required
                className="w-full px-4 py-3 bg-white text-sm text-gray-800 placeholder-gray-500 rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965]"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-3 px-6 bg-[#275965] hover:bg-[#1e4852] text-white font-medium text-sm rounded-xl transition-all cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'Sending Instructions...' : 'Send Reset Instructions'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
