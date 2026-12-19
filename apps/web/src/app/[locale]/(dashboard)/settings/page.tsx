'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api';
import { useProfileModal } from '@/components/profile/ProfileModalContext';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { Camera, Settings, Clock, Shield, Save, CheckCircle2, AlertCircle, X } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export default function SettingsPage() {
  const router = useRouter();
  const tProfile = useTranslations('profile');
  const { user } = useAuth();
  const { openProfileModal } = useProfileModal();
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
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-semibold backdrop-blur-md ${
            feedback.type === 'success'
              ? 'border-emerald-200/80 bg-emerald-50/90 text-emerald-800'
              : 'border-rose-200/80 bg-rose-50/90 text-rose-800'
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
            className="cursor-pointer rounded-lg p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* My Profile & Photo Card */}
      <section className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 p-5 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-4">
            <UserAvatar
              src={user?.avatarUrl}
              name={user?.name}
              className="h-16 w-16 text-lg ring-4 ring-indigo-100 shadow-md"
              fallbackClassName="bg-gradient-to-br from-[#172554] via-[#2D49D8] to-[#4E6BFF] text-white"
            />
            <div className="min-w-0">
              <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                {tProfile('settingsCardTitle')}
              </h2>
              <p className="mt-0.5 truncate text-xs font-semibold text-[#2D49D8]">
                {user?.name || 'Team Member'} · {user?.email || ''}
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                {tProfile('settingsCardSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openProfileModal}
            className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-4 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(45,73,216,0.55)] transition hover:from-[#233DBB] hover:to-[#3E58E5] whitespace-nowrap"
          >
            <Camera className="h-4 w-4" />
            <span>{tProfile('changePhotoBtn')}</span>
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-5 py-4 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl sm:px-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                <Settings className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold tracking-tight text-white">
                  Operational Defaults
                </h2>
                <p className="text-xs font-medium text-blue-100">
                  Applies across new worker onboarding and daily BD-time target windows.
                </p>
              </div>
            </div>
            <span className="hidden text-xs font-semibold text-blue-100 sm:inline">Asia/Dhaka</span>
          </div>
        </div>

        <div className="bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 p-4 backdrop-blur-xl sm:p-6">
          {isLoading ? (
            <div className="space-y-4">
              <div className="h-32 animate-pulse rounded-2xl border border-white/80 bg-indigo-100/50" />
              <div className="h-32 animate-pulse rounded-2xl border border-white/80 bg-indigo-100/50" />
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-5">
              <div className="rounded-2xl border border-white/90 bg-white/85 p-4 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.14)] backdrop-blur-md sm:p-5">
                <h3 className="mb-4 flex items-center gap-2.5 text-sm font-extrabold text-slate-900">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-indigo-200/80 bg-indigo-50 text-[#2D49D8]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <span>Timezone &amp; Daily Target Boundaries</span>
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-timezone"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      System Timezone
                    </label>
                    <input
                      id="settings-timezone"
                      type="text"
                      disabled
                      value={timezone}
                      className="h-10 w-full cursor-not-allowed rounded-xl border border-indigo-100 bg-slate-100/80 px-3 font-mono text-xs text-slate-700"
                    />
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Configured strictly to UTC+6 (Asia/Dhaka) for daily target cycles.
                    </p>
                  </div>
                  <div>
                    <span className="mb-1.5 block text-xs font-bold text-slate-700">
                      Instant Approval Mode
                    </span>
                    <label
                      htmlFor="autoApprove"
                      className="mt-1.5 flex h-10 cursor-pointer items-center gap-2.5 rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs font-semibold text-slate-800"
                    >
                      <input
                        type="checkbox"
                        id="autoApprove"
                        checked={autoApproval}
                        onChange={(e) => setAutoApproval(e.target.checked)}
                        className="h-4 w-4 cursor-pointer rounded accent-[#2D49D8]"
                      />
                      <span>Automatic Instant Approval on Valid Submissions</span>
                    </label>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Submissions immediately count towards targets without waiting in a manual review queue.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-white/90 bg-white/85 p-4 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.14)] backdrop-blur-md sm:p-5">
                <h3 className="mb-4 flex items-center gap-2.5 text-sm font-extrabold text-slate-900">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-emerald-600">
                    <Shield className="h-4 w-4" />
                  </span>
                  <span>Default Target Presets</span>
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-default-news"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Default Daily News Target
                    </label>
                    <input
                      id="settings-default-news"
                      type="number"
                      min="0"
                      value={defaultNewsTarget}
                      onChange={(e) => setDefaultNewsTarget(Number(e.target.value))}
                      className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs font-bold tabular-nums text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                    />
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Default number of articles assigned to newly created workers.
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="settings-default-video"
                      className="mb-1.5 block text-xs font-bold text-slate-700"
                    >
                      Default Daily Video Target
                    </label>
                    <input
                      id="settings-default-video"
                      type="number"
                      min="0"
                      value={defaultVideoTarget}
                      onChange={(e) => setDefaultVideoTarget(Number(e.target.value))}
                      className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs font-bold tabular-nums text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                    />
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      Default number of video uploads assigned to newly created workers.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex justify-end border-t border-indigo-100/80 pt-4">
                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(45,73,216,0.6)] transition hover:from-[#233DBB] hover:to-[#3E58E5] disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
