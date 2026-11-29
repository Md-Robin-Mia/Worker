'use client';

import React, { useState } from 'react';
import { useRouter } from '@/i18n/routing';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api';
import { Lock, Mail, AlertCircle, ArrowRight } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#F4F7FE] via-[#EFF2FF] to-[#E8EAFE] p-4">
      <div className="pointer-events-none absolute -left-24 top-0 h-72 w-72 rounded-full bg-[#5574FF]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-[#9865FF]/15 blur-3xl" />
      <div className="relative w-full max-w-md overflow-hidden rounded-[32px] border border-white bg-white shadow-[0_30px_90px_-35px_rgba(52,49,130,0.4)] ring-1 ring-indigo-100/70">
        {/* Top Header */}
        <div className="bg-gradient-to-br from-[#1E1C58] via-[#2D2B75] to-[#4E6BFF] p-8 text-white text-center relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-32 h-32 bg-white/10 rounded-full blur-2xl" />
          <div className="w-14 h-14 bg-white/15 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center mb-4 shadow-lg border border-white/20">
            <span className="font-black text-2xl text-white">N.</span>
          </div>
          <h2 className="text-2xl font-black tracking-tight">NewsWork<span className="text-[#4E6BFF]">.</span></h2>
          <p className="text-xs text-blue-100/80 mt-1 font-semibold">Workspace Management Dashboard</p>
        </div>

        {/* Form Body */}
        <div className="p-7 sm:p-8">
          <div className="mb-1 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-[#343182] to-[#5574FF] text-white">
              <Lock className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-lg font-bold text-slate-900">Sign in to your account</h3>
          </div>
          <p className="text-xs text-slate-500 mb-6">Enter your organizational credentials to continue</p>

          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-gradient-to-r from-rose-50 to-red-50 p-3 text-xs font-semibold text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5574FF]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@organization.com"
                  className="w-full rounded-xl border border-indigo-100 bg-[#F4F7FE] py-3 pl-10 pr-4 text-sm text-slate-800 outline-none transition-all focus:border-[#5574FF] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5574FF]" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-indigo-100 bg-[#F4F7FE] py-3 pl-10 pr-4 text-sm text-slate-800 outline-none transition-all focus:border-[#5574FF] focus:bg-white focus:ring-4 focus:ring-indigo-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer text-slate-600 font-medium">
                <input type="checkbox" className="h-4 w-4 rounded accent-[#5574FF]" defaultChecked />
                <span>Remember me</span>
              </label>
              <a href="#" className="font-semibold text-[#4E6BFF] hover:underline">
                Forgot password?
              </a>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mt-2 flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#343182] to-[#5574FF] py-3 text-sm font-bold text-white shadow-lg shadow-indigo-500/25 transition-all hover:brightness-110 disabled:opacity-70"
            >
              <span>{loading ? 'Authenticating...' : 'Sign In'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

