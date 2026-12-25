'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useNotifications } from '@/lib/notification-context';
import { Bell, CheckCircle2, Clock, Check, Inbox, RefreshCw } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';
import { PaginationControls } from '@/components/ui/PaginationControls';

const NOTIFICATIONS_PAGE_SIZE = 10;

function formatDhakaTime(iso?: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Dhaka',
  });
}

export default function NotificationsPage() {
  const {
    notifications,
    unreadCount,
    loading,
    isMarkingAll,
    markAllAsRead,
    markAsRead,
    refreshNotifications,
  } = useNotifications();

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(notifications.length / NOTIFICATIONS_PAGE_SIZE));
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const paginatedNotifications = useMemo(
    () =>
      notifications.slice(
        (page - 1) * NOTIFICATIONS_PAGE_SIZE,
        page * NOTIFICATIONS_PAGE_SIZE,
      ),
    [notifications, page],
  );

  const handleMarkAll = async () => {
    await markAllAsRead();
    setToastMessage('All notifications marked as read');
    setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const handleSingleRead = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await markAsRead(id);
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl border border-white/25 bg-[#172554]/95 px-4 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}

      <PageHero
        title="Notifications"
        description="Real-time alerts for work submissions, approvals, and daily targets."
        eyebrow="Inbox & alerts"
        icon={Bell}
      >
        <button
          type="button"
          onClick={() => refreshNotifications()}
          disabled={loading}
          className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/30 bg-white/15 px-3.5 text-xs font-bold text-white whitespace-nowrap backdrop-blur-md transition hover:bg-white/25 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>

        {unreadCount === 0 ? (
          <button
            type="button"
            disabled
            className="flex h-11 cursor-default items-center gap-1.5 rounded-xl border border-white/40 bg-white/95 px-4 text-xs font-bold text-emerald-700 whitespace-nowrap"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>All Caught Up</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleMarkAll}
            disabled={isMarkingAll}
            className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-white/50 bg-white/95 px-4 text-xs font-bold text-[#2D49D8] shadow-sm whitespace-nowrap backdrop-blur-md transition hover:bg-white disabled:opacity-60"
          >
            <Check className={`h-3.5 w-3.5 text-[#2D49D8] ${isMarkingAll ? 'animate-spin' : ''}`} />
            <span>{isMarkingAll ? 'Marking...' : 'Mark All Read'}</span>
          </button>
        )}
      </PageHero>

      <section className="overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl">
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-5 py-4 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl sm:px-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                <Bell className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-extrabold tracking-tight text-white">Alert Feed</h2>
                <p className="text-xs font-medium tabular-nums text-blue-100">
                  {unreadCount > 0 ? `${unreadCount} unread notifications` : 'All notifications read'} ·{' '}
                  {notifications.length.toLocaleString()} total
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-blue-100">Asia/Dhaka</span>
          </div>
        </div>

        <div className="bg-gradient-to-b from-[#EEF2FF]/75 via-white/85 to-[#EEF2FF]/50 backdrop-blur-xl">
          {loading && notifications.length === 0 ? (
            <div className="space-y-2.5 p-4 sm:p-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-2xl border border-white/80 bg-indigo-100/50 backdrop-blur-md"
                />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <div className="p-14 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-200/80 bg-indigo-50 text-[#2D49D8]">
                <Inbox className="h-6 w-6" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">No Notifications</h2>
              <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">
                You are completely up to date. Work submissions and daily target alerts will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 p-3 sm:p-5">
              {paginatedNotifications.map((n) => {
                const isUnread = !n.read;
                return (
                  <div
                    key={n._id}
                    className={`flex items-start gap-4 rounded-2xl border p-4 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.14)] backdrop-blur-md transition sm:px-5 ${
                      isUnread
                        ? 'border-indigo-200/90 bg-white hover:border-indigo-300'
                        : 'border-white/90 bg-white/80 hover:bg-white'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        isUnread
                          ? 'bg-gradient-to-br from-[#2D49D8] to-[#4E6BFF] text-white shadow-sm'
                          : 'bg-indigo-50 text-slate-400'
                      }`}
                    >
                      <Bell className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <h3
                            className={`truncate text-xs font-bold ${
                              isUnread ? 'text-slate-900' : 'text-slate-700'
                            }`}
                          >
                            {n.title}
                          </h3>
                          {isUnread && (
                            <span className="text-[11px] font-bold text-[#2D49D8]">· Unread</span>
                          )}
                        </div>
                        <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium tabular-nums text-slate-400">
                          <Clock className="h-3 w-3" />
                          <span>{formatDhakaTime(n.createdAt)} BD</span>
                        </span>
                      </div>
                      <p
                        className={`text-xs ${
                          isUnread ? 'font-medium text-slate-700' : 'text-slate-500'
                        }`}
                      >
                        {n.message}
                      </p>
                    </div>

                    {isUnread && (
                      <button
                        type="button"
                        onClick={(e) => handleSingleRead(n._id, e)}
                        aria-label={`Mark "${n.title}" as read`}
                        className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/75 px-2.5 text-[11px] font-bold text-[#2D49D8] transition hover:bg-indigo-100"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Mark read</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {notifications.length > NOTIFICATIONS_PAGE_SIZE && (
            <PaginationControls
              page={page}
              pageSize={NOTIFICATIONS_PAGE_SIZE}
              totalItems={notifications.length}
              onPageChange={setPage}
            />
          )}
        </div>
      </section>
    </div>
  );
}
