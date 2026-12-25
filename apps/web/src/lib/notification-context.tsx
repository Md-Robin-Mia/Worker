'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiRequest } from './api';
import { useAuth } from './auth-context';

export interface NotificationItem {
  _id: string;
  title: string;
  message: string;
  type?: string;
  read: boolean;
  link?: string;
  createdAt: string;
}

interface NotificationContextType {
  notifications: NotificationItem[];
  unreadCount: number;
  loading: boolean;
  isMarkingAll: boolean;
  markAllAsRead: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType>({
  notifications: [],
  unreadCount: 0,
  loading: false,
  isMarkingAll: false,
  markAllAsRead: async () => {},
  markAsRead: async () => {},
  refreshNotifications: async () => {},
});

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);
  const [isMarkingAll, setIsMarkingAll] = useState<boolean>(false);

  const refreshNotifications = useCallback(async () => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/notifications');
      if (res.success && res.data) {
        setNotifications(res.data.notifications || []);
        setUnreadCount(res.data.unreadCount ?? 0);
      }
    } catch (err) {
      console.error('[NotificationContext] Fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  useEffect(() => {
    if (!user) return;
    const onRefresh = () => void refreshNotifications();
    const onFocus = () => void refreshNotifications();
    window.addEventListener('newswork:notifications-updated', onRefresh);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('newswork:notifications-updated', onRefresh);
      window.removeEventListener('focus', onFocus);
    };
  }, [user, refreshNotifications]);

  const markAllAsRead = async () => {
    // 1. Optimistic instant update: update all state immediately
    setIsMarkingAll(true);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);

    try {
      const res = await apiRequest('/notifications/all/read', { method: 'PUT' });
      if (res.success && res.data?.unreadCount !== undefined) {
        setUnreadCount(res.data.unreadCount);
      }
    } catch (err) {
      console.error('[NotificationContext] Mark all read error:', err);
      // Re-sync on failure
      refreshNotifications();
    } finally {
      setIsMarkingAll(false);
    }
  };

  const markAsRead = async (id: string) => {
    // Optimistic single read update
    setNotifications((prev) =>
      prev.map((n) => (n._id === id ? { ...n, read: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PUT' });
    } catch (err) {
      console.error('[NotificationContext] Mark single read error:', err);
      refreshNotifications();
    }
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        isMarkingAll,
        markAllAsRead,
        markAsRead,
        refreshNotifications,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationContext);
}
