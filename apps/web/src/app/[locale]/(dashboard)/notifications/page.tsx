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
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#101F40] text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in fade-in slide-in-from-bottom-2 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <PageHero
        title="Notifications"
        description="Real-time alerts for work submissions, approvals, and daily targets."
        eyebrow="Inbox & alerts"
        icon={Bell}
      >
        {unreadCount > 0 ? (
          <span className="rounded-full border border-white/20 bg-white/15 px-3 py-2 text-xs font-bold text-white">
            {unreadCount} unread
          </span>
        ) : (
          <span className="rounded-full border border-emerald-200/30 bg-emerald-300/15 px-3 py-2 text-xs font-bold text-emerald-100">
            All read
          </span>
        )}
        <button
          onClick={() => refreshNotifications()}
          disabled={loading}
          title="Refresh notifications"
          className="rounded-xl border border-white/20 bg-white/10 p-2.5 text-white transition-colors hover:bg-white/20 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>

        {unreadCount === 0 ? (
          <button
            disabled
            className="flex cursor-default items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
            <span>All Caught Up</span>
          </button>
        ) : (
          <button
            onClick={handleMarkAll}
            disabled={isMarkingAll}
            className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-[#343182] shadow-sm transition-all hover:bg-indigo-50 active:scale-95 disabled:opacity-60"
          >
            <Check className={`h-3.5 w-3.5 text-[#4E6BFF] ${isMarkingAll ? 'animate-spin' : ''}`} />
            <span>{isMarkingAll ? 'Marking...' : 'Mark All Read'}</span>
          </button>
        )}
      </PageHero>

      {/* Notifications List */}
      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70 divide-y divide-slate-100">
        {loading && notifications.length === 0 ? (
          <div className="space-y-3 bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/60 p-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#343182] to-[#5574FF] text-white shadow-lg shadow-indigo-500/20">
              <RefreshCw className="h-5 w-5 animate-spin" />
            </div>
            <p className="text-xs font-semibold text-indigo-800">Loading notifications...</p>
          </div>
        ) : notifications.length === 0 ? (
          <div className="bg-gradient-to-br from-indigo-50/70 via-white to-blue-50/60 p-12 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#343182] to-[#5574FF] text-white shadow-lg shadow-indigo-500/20">
              <Inbox className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#343182]">No Notifications</h3>
            <p className="text-xs text-slate-500 max-w-xs mx-auto mt-1">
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
                className={`p-4 flex items-start gap-4 transition-all cursor-pointer ${
                  isUnread
                    ? 'bg-gradient-to-r from-indigo-50 via-blue-50/70 to-white hover:from-indigo-100/80 hover:via-blue-50 border-l-4 border-l-[#4E6BFF]'
                    : 'hover:bg-slate-50/60 border-l-4 border-l-transparent'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isUnread
                      ? 'bg-[#4E6BFF] text-white shadow-sm'
                      : 'bg-slate-100 text-slate-400'
                  }`}
                >
                  <Bell className="w-4 h-4" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-2">
                      <h4
                        className={`text-xs font-bold ${
                          isUnread ? 'text-slate-900' : 'text-slate-700'
                        }`}
                      >
                        {n.title}
                      </h4>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-[#4E6BFF] shrink-0" />
                      )}
                    </div>
                    <span className="ml-2 flex shrink-0 items-center gap-1 rounded-full bg-white/80 px-2 py-1 text-[11px] text-slate-500">
                      <Clock className="h-3 w-3" />
                      <span>
                        {new Date(n.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </span>
                  </div>
                  <p className={`text-xs ${isUnread ? 'text-slate-700 font-medium' : 'text-slate-500'}`}>
                    {n.message}
                  </p>
                </div>

                {isUnread && (
                  <button
                    onClick={(e) => handleSingleRead(n._id, e)}
                    title="Mark as read"
                    className="shrink-0 rounded-xl bg-white p-2 text-[#4E6BFF] shadow-sm transition-colors hover:bg-indigo-100"
                  >
                    <Check className="w-4 h-4" />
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

