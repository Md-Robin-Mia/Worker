'use client';

import React, { useState } from 'react';
import { useNotifications } from '@/lib/notification-context';
import { Bell, CheckCircle2, Clock, Check, Inbox, RefreshCw } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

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
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-xl bg-[#14213D] px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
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
        <span className="rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold tabular-nums text-white">
          {unreadCount > 0 ? `${unreadCount} unread` : 'All read'}
        </span>
        <button
          type="button"
          onClick={() => refreshNotifications()}
          disabled={loading}
          aria-label="Refresh notifications"
          className="cursor-pointer rounded-xl border border-white/20 bg-white/10 p-2.5 text-white transition hover:bg-white/20 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>

        {unreadCount === 0 ? (
          <button
            type="button"
            disabled
            className="flex cursor-default items-center gap-1.5 rounded-xl bg-white/90 px-3.5 py-2.5 text-xs font-bold text-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            <span>All Caught Up</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={handleMarkAll}
            disabled={isMarkingAll}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 disabled:opacity-60"
          >
            <Check className={`h-3.5 w-3.5 text-[#4E6BFF] ${isMarkingAll ? 'animate-spin' : ''}`} />
            <span>{isMarkingAll ? 'Marking...' : 'Mark All Read'}</span>
          </button>
        )}
      </PageHero>

      <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_2px_10px_-4px_rgba(20,33,61,0.06)]">
        {loading && notifications.length === 0 ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
              <Inbox className="h-6 w-6" />
            </div>
            <h2 className="text-sm font-bold text-slate-900">No Notifications</h2>
            <p className="mx-auto mt-1 max-w-xs text-xs text-slate-500">
              You are completely up to date. Work submissions and daily target alerts will appear here.
            </p>
          </div>
        ) : (
          notifications.map((n) => {
            const isUnread = !n.read;
            return (
              <div
                key={n._id}
                onClick={() => {
                  if (isUnread) markAsRead(n._id);
                }}
                className={`flex cursor-pointer items-start gap-4 p-4 transition-colors sm:px-5 ${
                  isUnread ? 'bg-indigo-50/45 hover:bg-indigo-50/75' : 'hover:bg-slate-50/70'
                }`}
              >
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isUnread
                      ? 'bg-[#4E6BFF] text-white'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Bell className="h-4 w-4" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <h3
                        className={`truncate text-xs font-bold ${
                          isUnread ? 'text-slate-900' : 'text-slate-700'
                        }`}
                      >
                        {n.title}
                      </h3>
                      {isUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-[#4E6BFF]" />}
                    </div>
                    <span className="flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-slate-400">
                      <Clock className="h-3 w-3" />
                      <span>
                        {new Date(n.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </span>
                  </div>
                  <p className={`text-xs ${isUnread ? 'font-medium text-slate-700' : 'text-slate-500'}`}>
                    {n.message}
                  </p>
                </div>

                {isUnread && (
                  <button
                    type="button"
                    onClick={(e) => handleSingleRead(n._id, e)}
                    aria-label="Mark as read"
                    title="Mark as read"
                    className="shrink-0 cursor-pointer rounded-xl border border-slate-200 bg-white p-2 text-[#4E6BFF] transition hover:border-[#4E6BFF]/40 hover:bg-indigo-50"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
