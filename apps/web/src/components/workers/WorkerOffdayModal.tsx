'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { normalizeOffDays } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { UserAvatar } from '@/components/profile/UserAvatar';
import {
  buildMonthCalendarGrid,
  formatMonthYearTitle,
  formatShortOffDayLabel,
  getDhakaTodayKey,
  getMonthOffDays,
  parseYearMonthFromDateKey,
  removeMonthOffDays,
  shiftYearMonth,
  toggleOffDayDate,
  type YearMonth,
} from '@/lib/offday-calendar-utils';
import type { TeamMemberRecord } from '@/lib/team-directory-utils';
import {
  AlertCircle,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';

interface WorkerOffdayModalProps {
  member: TeamMemberRecord | null;
  onClose: () => void;
  onSaved: (workerId: string, offDays: string[], message: string) => void;
}

const WEEKDAY_LABELS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LABELS_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];

export function WorkerOffdayModal({ member, onClose, onSaved }: WorkerOffdayModalProps) {
  const t = useTranslations('teamDirectory');
  const locale = useLocale();
  const dateLocale = locale === 'bn' ? 'bn-BD' : 'en-US';
  const weekdayLabels = locale === 'bn' ? WEEKDAY_LABELS_BN : WEEKDAY_LABELS_EN;

  const todayKey = useMemo(() => getDhakaTodayKey(), []);
  const [viewMonth, setViewMonth] = useState<YearMonth>(() => parseYearMonthFromDateKey(todayKey));
  const [selectedDates, setSelectedDates] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!member) return;
    setSelectedDates(normalizeOffDays(member.offDays));
    setViewMonth(parseYearMonthFromDateKey(getDhakaTodayKey()));
    setError('');
  }, [member]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, saving, onClose]);

  const initialDates = useMemo(() => normalizeOffDays(member?.offDays), [member?.offDays]);
  const hasChanges = useMemo(() => {
    if (initialDates.length !== selectedDates.length) return true;
    return initialDates.some((d, idx) => d !== selectedDates[idx]);
  }, [initialDates, selectedDates]);

  const selectedSet = useMemo(() => new Set(selectedDates), [selectedDates]);
  const calendarCells = useMemo(() => buildMonthCalendarGrid(viewMonth), [viewMonth]);
  const monthSelectedDates = useMemo(
    () => getMonthOffDays(selectedDates, viewMonth),
    [selectedDates, viewMonth],
  );
  const monthTitle = useMemo(
    () => formatMonthYearTitle(viewMonth, dateLocale),
    [viewMonth, dateLocale],
  );

  if (!member) return null;

  const handleToggleDate = (dateKey: string) => {
    if (saving) return;
    setSelectedDates((prev) => toggleOffDayDate(prev, dateKey));
  };

  const handleClearMonth = () => {
    if (saving || monthSelectedDates.length === 0) return;
    setSelectedDates((prev) => removeMonthOffDays(prev, viewMonth));
  };

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await apiRequest<{ id: string; offDays: string[] }>(
        `/users/${member.id}/offdays`,
        {
          method: 'PUT',
          body: JSON.stringify({ offDays: selectedDates }),
        },
      );
      if (res.success && res.data) {
        const savedDates = normalizeOffDays(res.data.offDays);
        onSaved(
          member.id,
          savedDates,
          t('offdaysSavedSuccess', {
            name: member.name,
            count: savedDates.length,
          }),
        );
        onClose();
      } else {
        setError(res.message || t('offdaysSaveFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('offdaysSaveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="worker-offday-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-[24px] border border-white/80 bg-white/95 shadow-[0_28px_70px_-24px_rgba(23,37,84,0.45)] backdrop-blur-2xl">
        {/* Header */}
        <div className="relative overflow-hidden bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-5 py-4 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 to-transparent"
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <UserAvatar
                src={member.avatarUrl}
                name={member.name}
                className="h-10 w-10 border border-white/35 text-xs shadow-sm"
              />
              <div className="min-w-0">
                <h2
                  id="worker-offday-modal-title"
                  className="flex items-center gap-1.5 truncate text-base font-extrabold tracking-tight"
                >
                  <CalendarOff className="h-4 w-4 shrink-0 text-amber-300" />
                  <span className="truncate">{member.name}</span>
                </h2>
                <p className="mt-0.5 text-[11px] font-medium text-blue-100">
                  {t('offdayModalSubtitle')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label={t('closeModal')}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Month Controls */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMonth((prev) => shiftYearMonth(prev, -1))}
                aria-label="Previous month"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-[#2D49D8]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-[140px] text-center text-sm font-extrabold text-slate-900">
                {monthTitle}
              </span>
              <button
                type="button"
                onClick={() => setViewMonth((prev) => shiftYearMonth(prev, 1))}
                aria-label="Next month"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-[#2D49D8]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMonth(parseYearMonthFromDateKey(todayKey))}
                className="h-8 cursor-pointer rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-[11px] font-bold text-[#2D49D8] transition hover:bg-indigo-100"
              >
                {t('offdayToday')}
              </button>
              <button
                type="button"
                onClick={handleClearMonth}
                disabled={monthSelectedDates.length === 0 || saving}
                className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t('offdayClearMonth')}</span>
              </button>
            </div>
          </div>

          {/* Calendar Grid */}
          <div className="rounded-2xl border border-indigo-100/90 bg-slate-50/75 p-3">
            <div className="mb-1.5 grid grid-cols-7 gap-1 text-center">
              {weekdayLabels.map((label, idx) => (
                <div
                  key={label}
                  className={`py-1 text-[11px] font-bold uppercase tracking-wide ${
                    idx === 5 ? 'text-rose-600' : 'text-slate-500'
                  }`}
                >
                  {label}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell) => {
                const isSelected = selectedSet.has(cell.dateKey);
                const isToday = cell.dateKey === todayKey;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${cell.dateKey}${isSelected ? ' (Offday)' : ''}`}
                    onClick={() => handleToggleDate(cell.dateKey)}
                    className={`relative flex h-10 cursor-pointer flex-col items-center justify-center rounded-xl text-xs font-bold tabular-nums transition ${
                      isSelected
                        ? 'bg-gradient-to-br from-rose-500 to-rose-600 text-white shadow-sm hover:from-rose-600 hover:to-rose-700'
                        : cell.inCurrentMonth
                          ? cell.isWeekendFriday
                            ? 'border border-rose-100 bg-rose-50/70 text-rose-700 hover:border-rose-300 hover:bg-rose-100/80'
                            : 'border border-slate-200/80 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/70'
                          : 'bg-transparent text-slate-300 hover:bg-slate-100 hover:text-slate-500'
                    } ${
                      isToday
                        ? isSelected
                          ? 'ring-2 ring-amber-300 ring-offset-1'
                          : 'ring-2 ring-[#2D49D8] ring-offset-1'
                        : ''
                    }`}
                  >
                    <span>{cell.day}</span>
                    {isSelected && (
                      <span className="mt-0.5 h-1 w-1 rounded-full bg-white/90" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Legend & Selected Dates Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-slate-500">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded bg-rose-500" />
                <span>{t('offdayLegendSelected')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded border border-slate-200 bg-white ring-2 ring-[#2D49D8]" />
                <span>{t('offdayToday')}</span>
              </span>
            </div>
            <span className="font-bold tabular-nums text-slate-700">
              {t('offdayTotalSelected', { count: selectedDates.length })}
            </span>
          </div>

          <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-3">
            <p className="text-[11px] font-bold text-amber-900">
              {t('offdaySelectedInMonth', {
                month: monthTitle,
                count: monthSelectedDates.length,
              })}
            </p>
            {monthSelectedDates.length === 0 ? (
              <p className="mt-1 text-[11px] text-amber-800/80">{t('offdayNoDatesHint')}</p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {monthSelectedDates.map((dateKey) => (
                  <button
                    key={dateKey}
                    type="button"
                    onClick={() => handleToggleDate(dateKey)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50"
                  >
                    <span>{formatShortOffDayLabel(dateKey, dateLocale)}</span>
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="h-10 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            {t('cancel')}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !hasChanges}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>{saving ? t('saving') : t('offdaySaveButton')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
