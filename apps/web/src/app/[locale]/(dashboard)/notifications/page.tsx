'use client';

import React, { useState } from 'react';
import { useNotifications } from '@/lib/notification-context';
import { Bell, CheckCircle2, Clock, Check, Inbox, RefreshCw } from 'lucide-react';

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
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#101F40] text-white px-4 py-2.5 rounded-xl shadow-xl flex items-center gap-2 text-xs font-semibold animate-in fade-in slide-in-from-bottom-2 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">Notifications</h1>
            {unreadCount > 0 ? (
              <span className="px-2.5 py-0.5 bg-[#4E6BFF] text-white text-[11px] font-bold rounded-full shadow-sm">
                {unreadCount} unread
              </span>
            ) : (
              <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-700 text-[11px] font-bold rounded-full">
                All read
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time alerts for work submissions, approvals, and daily targets
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => refreshNotifications()}
            disabled={loading}
            title="Refresh notifications"
            className="p-2 bg-white border border-[#E5E9F2] hover:bg-slate-50 text-slate-600 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#4E6BFF]' : ''}`} />
          </button>

          {unreadCount === 0 ? (
            <button
              disabled
              className="px-3.5 py-2 bg-slate-50 border border-[#E5E9F2] text-slate-400 text-xs font-bold rounded-lg flex items-center gap-1.5 cursor-default transition-all"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              <span>All Caught Up</span>
            </button>
          ) : (
            <button
              onClick={handleMarkAll}
              disabled={isMarkingAll}
              className="px-3.5 py-2 bg-white border border-[#E5E9F2] hover:bg-slate-50 hover:border-slate-300 text-slate-800 text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm active:scale-95 transition-all cursor-pointer"
            >
              <Check className={`w-3.5 h-3.5 text-[#4E6BFF] ${isMarkingAll ? 'animate-spin' : ''}`} />
              <span>{isMarkingAll ? 'Marking...' : 'Mark All Read'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Notifications List */}
      <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm divide-y divide-slate-100 overflow-hidden">
        {loading && notifications.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-8 h-8 mx-auto border-2 border-[#4E6BFF] border-t-transparent rounded-full animate-spin" />
            <p className="text-xs text-slate-500">Loading notifications...</p>
          </div>
        ) : notifications.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 bg-slate-100 text-slate-400 rounded-2xl flex items-center justify-center mx-auto mb-3">
              <Inbox className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-800">No Notifications</h3>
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
                    ? 'bg-blue-50/40 hover:bg-blue-50/70 border-l-4 border-l-[#4E6BFF]'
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
                    <span className="text-[11px] text-slate-400 flex items-center gap-1 shrink-0 ml-2">
                      <Clock className="w-3 h-3" />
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
                    className="p-1.5 text-slate-400 hover:text-[#4E6BFF] hover:bg-blue-100 rounded-lg transition-colors shrink-0"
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

