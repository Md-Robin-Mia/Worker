'use client';

import React, { useState } from 'react';
import { useRouter } from '@/i18n/routing';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api';
import { Lock, Mail, AlertCircle, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const doLogin = async (loginEmail: string, loginPass: string) => {
    setLoading(true);
    setError('');

    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPass.trim(),
        }),
      });

      if (res.success && res.data) {
        login(res.data.token, res.data.user);
        router.push('/dashboard');
      } else {
        setError(res.message || 'Invalid email or password');
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await doLogin(email, password);
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#EEF2FF] via-[#F6F8FC] to-[#E0E7FF] p-4">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-[#4E6BFF]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-[#172554]/15 blur-3xl"
      />

      <div className="relative w-full max-w-md overflow-hidden rounded-[28px] border border-white/80 bg-white/80 shadow-[0_28px_70px_-24px_rgba(23,37,84,0.32),inset_0_1px_0_rgba(255,255,255,0.95)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        {/* Top Frosted Navy-Indigo Header */}
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-8 py-8 text-center text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-white/20 blur-2xl"
          />
          <div className="relative flex justify-center">
            <BrandLogo inverse />
          </div>
          <p className="relative mt-2 text-xs font-medium text-blue-100/90">
            Newsroom Operations &amp; Target Tracking
          </p>
        </div>

        {/* Form Body */}
        <div className="bg-gradient-to-b from-white/80 to-[#EEF2FF]/40 p-7 sm:p-8">
          <div className="mb-1 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-[#2D49D8]">
              <Lock className="h-4 w-4" />
            </span>
            <h1 className="text-lg font-extrabold text-slate-900">Sign in to your account</h1>
          </div>
          <p className="mb-6 text-xs text-slate-500">
            Enter your organizational credentials to continue.
          </p>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/90 p-3 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.com"
                  className="h-11 w-full rounded-xl border border-indigo-100 bg-white/85 pl-10 pr-4 text-sm text-slate-900 outline-none backdrop-blur-sm transition focus:border-[#4E6BFF] focus:bg-white focus:ring-4 focus:ring-[#4E6BFF]/10"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="h-11 w-full rounded-xl border border-indigo-100 bg-white/85 pl-10 pr-11 text-sm text-slate-900 outline-none backdrop-blur-sm transition focus:border-[#4E6BFF] focus:bg-white focus:ring-4 focus:ring-[#4E6BFF]/10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-indigo-50 hover:text-[#2D49D8]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] text-sm font-bold text-white shadow-[0_10px_24px_-8px_rgba(45,73,216,0.65)] transition hover:from-[#233DBB] hover:to-[#3E58E5] disabled:cursor-not-allowed disabled:opacity-70"
            >
              <span>{loading ? 'Signing in...' : 'Sign In'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
