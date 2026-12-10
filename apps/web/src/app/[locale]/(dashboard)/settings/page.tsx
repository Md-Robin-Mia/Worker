'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from '@/i18n/routing';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api';
import { Settings, Clock, Shield, Save, CheckCircle2, AlertCircle, X } from 'lucide-react';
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
      router.replace('/dashboard');
    }
  }, [user, router]);

  useEffect(() => {
    let active = true;
    apiRequest('/settings')
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          if (res.data.defaultNewsTarget !== undefined) setDefaultNewsTarget(res.data.defaultNewsTarget);
          if (res.data.defaultVideoTarget !== undefined) setDefaultVideoTarget(res.data.defaultVideoTarget);
          if (res.data.autoApproval !== undefined) setAutoApproval(res.data.autoApproval);
          if (res.data.timezone) setTimezone(res.data.timezone);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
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
          message: 'System settings saved and applied successfully!',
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
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-4 rounded-2xl border border-slate-200/80 bg-white p-6">
          <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : (
        <form
          onSubmit={handleSave}
          className="space-y-5 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-4px_rgba(20,33,61,0.06)] sm:p-7"
        >
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
            <h2 className="mb-4 flex items-center gap-2.5 text-sm font-bold text-slate-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
                <Clock className="h-4 w-4" />
              </span>
              <span>Timezone &amp; Daily Target Boundaries</span>
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  System Timezone
                </label>
                <input
                  type="text"
                  disabled
                  value={timezone}
                  className="w-full cursor-not-allowed rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 font-mono text-xs text-slate-700"
                />
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Configured strictly to UTC+6 (Asia/Dhaka) for daily target cycles.
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Instant Approval Mode
                </label>
                <label
                  htmlFor="autoApprove"
                  className="mt-2 flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-slate-800"
                >
                  <input
                    type="checkbox"
                    id="autoApprove"
                    checked={autoApproval}
                    onChange={(e) => setAutoApproval(e.target.checked)}
                    className="h-4 w-4 cursor-pointer rounded accent-[#4E6BFF]"
                  />
                  <span>Automatic Instant Approval on Valid Submissions</span>
                </label>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Submissions immediately count towards targets without waiting in a manual review queue.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5">
            <h2 className="mb-4 flex items-center gap-2.5 text-sm font-bold text-slate-900">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-emerald-600">
                <Shield className="h-4 w-4" />
              </span>
              <span>Default Target Presets</span>
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Default Daily News Target
                </label>
                <input
                  type="number"
                  min="0"
                  value={defaultNewsTarget}
                  onChange={(e) => setDefaultNewsTarget(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold tabular-nums text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Default number of articles assigned to newly created workers.
                </p>
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Default Daily Video Target
                </label>
                <input
                  type="number"
                  min="0"
                  value={defaultVideoTarget}
                  onChange={(e) => setDefaultVideoTarget(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold tabular-nums text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Default number of video uploads assigned to newly created workers.
                </p>
              </div>
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-4">
            <button
              type="submit"
              disabled={isSaving}
              className="flex cursor-pointer items-center gap-2 rounded-xl bg-[#4E6BFF] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#3B55E6] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
