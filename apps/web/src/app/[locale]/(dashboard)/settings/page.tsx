'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from '@/i18n/routing';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api';
import { Settings, Clock, Globe, Shield, Save, CheckCircle, AlertCircle } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export default function SettingsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [defaultNewsTarget, setDefaultNewsTarget] = useState(10);
  const [defaultVideoTarget, setDefaultVideoTarget] = useState(5);
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [autoApproval, setAutoApproval] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (user && user.role === 'WORKER') {
      router.push('/dashboard');
    }
  }, [user, router]);

  useEffect(() => {
    apiRequest('/settings')
      .then((res) => {
        if (res.success && res.data) {
          if (res.data.defaultNewsTarget !== undefined) setDefaultNewsTarget(res.data.defaultNewsTarget);
          if (res.data.defaultVideoTarget !== undefined) setDefaultVideoTarget(res.data.defaultVideoTarget);
          if (res.data.autoApproval !== undefined) setAutoApproval(res.data.autoApproval);
          if (res.data.timezone) setTimezone(res.data.timezone);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);

    try {
      const res = await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          defaultNewsTarget,
          defaultVideoTarget,
          autoApproval,
          timezone,
        }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'System settings saved and applied to database successfully!',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Failed to save settings.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An error occurred while saving.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="System Configuration"
        description="Manage operational parameters, timezone boundaries, and target presets."
        eyebrow="Workspace controls"
        icon={Settings}
      />

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-2xl border p-4 text-xs font-semibold shadow-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-800'
              : 'border-rose-200 bg-gradient-to-r from-rose-50 to-red-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-red-600" />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70">✕</button>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-5 rounded-[26px] border border-white bg-white p-5 shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70 sm:p-7">
        <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/80 to-blue-50/60 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-[#134E4A] to-[#14B8A6] text-white shadow-sm">
              <Clock className="h-4 w-4" />
            </span>
            <span>Timezone & Daily Target Boundaries</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">System Timezone</label>
              <input
                type="text"
                disabled
                value={timezone}
                className="w-full cursor-not-allowed rounded-xl border border-indigo-100 bg-white/80 px-3 py-2.5 text-xs font-mono text-indigo-900"
              />
              <p className="text-[11px] text-slate-400 mt-1">Configured strictly to UTC+6 (Asia/Dhaka) for daily target cycles.</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Instant Approval Mode</label>
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="checkbox"
                  id="autoApprove"
                  checked={autoApproval}
                  onChange={(e) => setAutoApproval(e.target.checked)}
                  className="h-4 w-4 cursor-pointer rounded accent-[#14B8A6] focus:ring-0"
                />
                <label htmlFor="autoApprove" className="text-xs font-semibold text-slate-700 cursor-pointer">
                  Automatic Instant Approval on Valid Submissions
                </label>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Submissions immediately count towards targets without waiting in a manual review queue.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/80 to-teal-50/50 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white shadow-sm">
              <Shield className="h-4 w-4" />
            </span>
            <span>Default Target Presets</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Daily News Target</label>
              <input
                type="number"
                min="0"
                value={defaultNewsTarget}
                onChange={(e) => setDefaultNewsTarget(Number(e.target.value))}
                className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-100"
              />
              <p className="text-[11px] text-slate-400 mt-1">Default number of articles assigned to newly created workers.</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Daily Video Target</label>
              <input
                type="number"
                min="0"
                value={defaultVideoTarget}
                onChange={(e) => setDefaultVideoTarget(Number(e.target.value))}
                className="w-full rounded-xl border border-teal-200 bg-white px-3 py-2.5 text-xs text-slate-800 outline-none transition focus:border-teal-500 focus:ring-4 focus:ring-teal-100"
              />
              <p className="text-[11px] text-slate-400 mt-1">Default number of video uploads assigned to newly created workers.</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-4">
          <button
            type="submit"
            disabled={isSaving}
            className="flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#134E4A] to-[#14B8A6] px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-500/20 transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

