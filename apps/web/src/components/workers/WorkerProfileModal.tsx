'use client';

import React, { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api';
import {
  formatDhakaJoinDate,
  formatTeamRoleLabel,
  getMemberDepartmentName,
  getMemberInitials,
  type TeamMemberRecord,
} from '@/lib/team-directory-utils';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Mail,
  Newspaper,
  Phone,
  Pencil,
  Video,
  X,
} from 'lucide-react';

const numberFormat = new Intl.NumberFormat();

interface WorkerProfilePayload {
  worker: TeamMemberRecord;
  stats: {
    today: {
      date?: string;
      newsCount: number;
      videoCount: number;
      newsTarget: number;
      videoTarget: number;
      completionPercentage: number;
      targetMet?: boolean;
    };
    totalNews: number;
    totalVideos: number;
    totalWorks: number;
    flaggedCount: number;
    revokedCount: number;
  };
  targetHistory: Array<{
    _id?: string;
    date: string;
    newsTarget: number;
    videoTarget: number;
  }>;
}

interface WorkerProfileModalProps {
  member: TeamMemberRecord | null;
  onClose: () => void;
  onEdit: (member: TeamMemberRecord) => void;
}

export function WorkerProfileModal({ member, onClose, onEdit }: WorkerProfileModalProps) {
  const t = useTranslations('teamDirectory');
  const [profile, setProfile] = useState<WorkerProfilePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!member) {
      setProfile(null);
      setError(null);
      return;
    }

    let active = true;
    const loadProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await apiRequest<WorkerProfilePayload>(`/users/${member.id}/profile`);
        if (!active) return;
        if (res.success && res.data) {
          setProfile(res.data);
        } else {
          setError(res.message || t('profileLoadError'));
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : t('profileLoadError'));
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadProfile();
    return () => {
      active = false;
    };
  }, [member, t]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, onClose]);

  if (!member) return null;

  const displayMember = profile?.worker || member;
  const todayStats = profile?.stats.today;
  const newsTarget = todayStats?.newsTarget ?? 0;
  const newsCount = todayStats?.newsCount ?? 0;
  const videoTarget = todayStats?.videoTarget ?? 0;
  const videoCount = todayStats?.videoCount ?? 0;
  const newsPct = newsTarget > 0 ? Math.min(100, Math.round((newsCount / newsTarget) * 100)) : 0;
  const videoPct = videoTarget > 0 ? Math.min(100, Math.round((videoCount / videoTarget) * 100)) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="worker-profile-modal-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
      >
        {/* Frosted Navy-Indigo Header */}
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-5 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-white/40 bg-white/20 text-sm font-extrabold text-white shadow-md">
                {displayMember.avatarUrl ? (
                  <img
                    src={displayMember.avatarUrl}
                    alt={displayMember.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  getMemberInitials(displayMember.name)
                )}
              </div>
              <div className="min-w-0">
                <h2
                  id="worker-profile-modal-title"
                  className="truncate text-lg font-extrabold text-white"
                >
                  {displayMember.name}
                </h2>
                <p className="mt-0.5 truncate text-xs font-medium text-blue-100">
                  {formatTeamRoleLabel(displayMember.role)} · {getMemberDepartmentName(displayMember)} ·{' '}
                  {displayMember.active ? t('statusActive') : t('statusInactive')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(displayMember);
                }}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/30 bg-white/15 px-3 text-xs font-bold text-white whitespace-nowrap backdrop-blur-md transition hover:bg-white/25"
              >
                <Pencil className="h-3.5 w-3.5 shrink-0" />
                <span>{t('editAction')}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('closeModal')}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-5 bg-gradient-to-b from-[#EEF2FF]/70 via-white to-[#EEF2FF]/40 p-6">
          {/* Contact & Account Metadata */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-indigo-100/80 pb-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-[#4E6BFF]" />
              <span>{displayMember.email}</span>
            </span>
            {displayMember.phone && (
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Phone className="h-3.5 w-3.5 text-[#4E6BFF]" />
                <span>{displayMember.phone}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <CalendarDays className="h-3.5 w-3.5 text-[#4E6BFF]" />
              <span>
                {t('joinedPrefix')} {formatDhakaJoinDate(displayMember.createdAt)} (BD)
              </span>
            </span>
          </div>

          {loading ? (
            <div className="space-y-3 py-4">
              <div className="h-24 animate-pulse rounded-2xl bg-indigo-100/60" />
              <div className="h-20 animate-pulse rounded-2xl bg-indigo-100/60" />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          ) : profile ? (
            <>
              {/* Today's Output in Asia/Dhaka */}
              <div className="rounded-2xl border border-white/90 bg-white/85 p-4 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.16)] backdrop-blur-md">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#2D49D8]">
                    {t('todayProgressHeading')}
                  </h3>
                  <span className="text-[11px] font-semibold tabular-nums text-slate-500">
                    Asia/Dhaka · {todayStats?.completionPercentage ?? 0}%
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                        <Newspaper className="h-3.5 w-3.5 text-[#4E6BFF]" />
                        {t('newsLabel')}
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {numberFormat.format(newsCount)}
                        <span className="font-medium text-slate-400">
                          {' '}
                          / {numberFormat.format(newsTarget)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-indigo-100/80">
                      <div
                        className={`h-full rounded-full ${
                          newsTarget > 0 && newsCount >= newsTarget
                            ? 'bg-gradient-to-r from-emerald-500 to-emerald-400'
                            : 'bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF]'
                        }`}
                        style={{ width: `${newsPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                        <Video className="h-3.5 w-3.5 text-rose-500" />
                        {t('videoLabel')}
                      </span>
                      <span className="font-extrabold text-slate-900">
                        {numberFormat.format(videoCount)}
                        <span className="font-medium text-slate-400">
                          {' '}
                          / {numberFormat.format(videoTarget)}
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-rose-100/75">
                      <div
                        className={`h-full rounded-full ${
                          videoTarget > 0 && videoCount >= videoTarget
                            ? 'bg-gradient-to-r from-emerald-500 to-emerald-400'
                            : 'bg-gradient-to-r from-[#E11D48] to-[#F43F5E]'
                        }`}
                        style={{ width: `${videoPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Lifetime Production Totals */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-indigo-100/90 bg-white/85 p-3">
                  <p className="text-[11px] font-medium text-slate-500">{t('totalNewsLabel')}</p>
                  <p className="mt-1 text-lg font-black tabular-nums text-slate-900">
                    {numberFormat.format(profile.stats.totalNews)}
                  </p>
                </div>
                <div className="rounded-xl border border-indigo-100/90 bg-white/85 p-3">
                  <p className="text-[11px] font-medium text-slate-500">{t('totalVideosLabel')}</p>
                  <p className="mt-1 text-lg font-black tabular-nums text-slate-900">
                    {numberFormat.format(profile.stats.totalVideos)}
                  </p>
                </div>
                <div className="rounded-xl border border-indigo-100/90 bg-white/85 p-3">
                  <p className="text-[11px] font-medium text-slate-500">{t('flaggedLabel')}</p>
                  <p className="mt-1 text-lg font-black tabular-nums text-amber-700">
                    {numberFormat.format(profile.stats.flaggedCount)}
                  </p>
                </div>
                <div className="rounded-xl border border-indigo-100/90 bg-white/85 p-3">
                  <p className="text-[11px] font-medium text-slate-500">{t('revokedLabel')}</p>
                  <p className="mt-1 text-lg font-black tabular-nums text-rose-600">
                    {numberFormat.format(profile.stats.revokedCount)}
                  </p>
                </div>
              </div>

              {/* Recent Target History */}
              {profile.targetHistory && profile.targetHistory.length > 0 && (
                <div className="rounded-2xl border border-white/90 bg-white/85 p-4 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.14)] backdrop-blur-md">
                  <h3 className="mb-2.5 text-xs font-extrabold uppercase tracking-wider text-slate-700">
                    {t('recentTargetsHeading')}
                  </h3>
                  <div className="divide-y divide-indigo-100/70">
                    {profile.targetHistory.slice(0, 5).map((entry) => (
                      <div
                        key={entry._id || entry.date}
                        className="flex items-center justify-between py-2 text-xs tabular-nums"
                      >
                        <span className="font-semibold text-slate-800">{entry.date}</span>
                        <span className="text-slate-600">
                          {t('newsLabel')}:{' '}
                          <strong className="text-slate-900">
                            {numberFormat.format(entry.newsTarget)}
                          </strong>{' '}
                          · {t('videoLabel')}:{' '}
                          <strong className="text-slate-900">
                            {numberFormat.format(entry.videoTarget)}
                          </strong>
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {todayStats?.targetMet && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{t('todayTargetMetNote')}</span>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
