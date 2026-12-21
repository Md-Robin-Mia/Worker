'use client';

import React from 'react';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notification-context';
import { BrandLogo } from '@/components/BrandLogo';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { useProfileModal } from '@/components/profile/ProfileModalContext';
import {
  Camera,
  LayoutDashboard,
  Users,
  Newspaper,
  Facebook,
  FileText,
  Share2,
  Video,
  Clapperboard,
  TrendingUp,
  BarChart3,
  CalendarDays,
  Bell,
  History,
  Settings,
  LogOut,
  Globe,
  X,
} from 'lucide-react';

interface SidebarProps {
  collapsed?: boolean;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
}

function formatRoleLabel(role?: string): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'MANAGER') return 'Manager';
  return 'Worker';
}

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('nav');
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const { openProfileModal } = useProfileModal();

  const toggleLanguage = () => {
    onMobileClose?.();
    router.replace(pathname, { locale: locale === 'en' ? 'bn' : 'en' });
  };

  const navItems = [
    { label: t('dashboard'), href: '/dashboard', icon: LayoutDashboard },
    { label: t('manageWorkers'), href: '/workers', icon: Users, role: ['SUPER_ADMIN', 'MANAGER'] },
    { label: t('newspapers'), href: '/newspapers', icon: Newspaper, role: ['SUPER_ADMIN', 'MANAGER'] },
    { label: t('facebookPages'), href: '/facebook-pages', icon: Facebook, role: ['SUPER_ADMIN', 'MANAGER'] },
    { label: t('allNews'), href: '/submissions/news', icon: FileText },
    { label: t('wpAutoPost'), href: '/wordpress-publisher', icon: Share2 },
    { label: t('allVideos'), href: '/submissions/videos', icon: Video },
    { label: t('fbVideoAutoPost'), href: '/facebook-publisher', icon: Clapperboard },
    { label: t('workerPerformance'), href: '/performance', icon: TrendingUp },
    { label: t('dailyReport'), href: '/daily-report', icon: CalendarDays, role: ['SUPER_ADMIN', 'MANAGER'] },
    { label: t('reportsAnalytics'), href: '/reports', icon: BarChart3, role: ['SUPER_ADMIN', 'MANAGER'] },
    {
      label: t('notifications'),
      href: '/notifications',
      icon: Bell,
      badge: unreadCount > 0 ? unreadCount : undefined,
    },
    { label: t('activityLogs'), href: '/activity-logs', icon: History, role: ['SUPER_ADMIN', 'MANAGER'] },
    { label: t('settings'), href: '/settings', icon: Settings, role: ['SUPER_ADMIN', 'MANAGER'] },
  ];

  return (
    <>
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={onMobileClose}
          className="fixed inset-0 z-40 bg-[#0F172A]/65 backdrop-blur-md md:hidden"
        />
      )}
      <aside
        className={`${
          mobileOpen ? 'flex' : 'hidden'
        } fixed inset-y-0 left-0 z-50 h-[100dvh] w-72 max-w-[calc(100vw-2rem)] shrink-0 flex-col border-r border-white/10 bg-gradient-to-b from-[#111827] via-[#172554] to-[#1E293B] text-slate-300 shadow-[8px_0_32px_-18px_rgba(15,23,42,0.55)] transition-transform duration-300 md:sticky md:top-0 md:flex md:h-screen md:w-64 md:translate-x-0`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-5">
          <div className="w-[196px]">
            <BrandLogo inverse />
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onMobileClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF] md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Menu */}
        <nav
          id="primary-navigation"
          aria-label="Primary navigation"
          className="flex-1 space-y-1 overflow-y-auto px-3 py-3 scrollbar-thin scrollbar-thumb-slate-700"
        >
          {navItems.map((item) => {
            if (item.role && user && !item.role.includes(user.role)) {
              return null;
            }

            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onMobileClose}
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF] ${
                  isActive
                    ? 'bg-[#4E6BFF] text-white shadow-[0_6px_16px_-6px_rgba(78,107,255,0.65)]'
                    : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-white' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </div>
                {item.badge !== undefined && (
                  <span
                    className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      isActive ? 'bg-white text-[#14213D]' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Footer Controls */}
        <div className="space-y-2 border-t border-white/10 p-3">
          <button
            type="button"
            onClick={toggleLanguage}
            className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-left text-xs font-semibold text-slate-200 transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF]"
          >
            <Globe className="h-4 w-4 shrink-0 text-[#93ADFF]" />
            <span>{locale === 'en' ? 'English' : 'বাংলা'}</span>
            <span className="ml-auto rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-blue-100">
              {locale === 'en' ? 'বাংলা' : 'English'}
            </span>
          </button>

          <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.05] px-2.5 py-2 transition hover:bg-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                onMobileClose?.();
                openProfileModal();
              }}
              aria-label={t('editProfilePhoto')}
              title={t('editProfilePhoto')}
              className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF]"
            >
              <span className="relative shrink-0">
                <UserAvatar
                  src={user?.avatarUrl}
                  name={user?.name}
                  shape="rounded"
                  className="h-9 w-9 text-xs ring-1 ring-white/25 transition group-hover:ring-[#93ADFF]"
                  fallbackClassName="bg-[#4E6BFF]/25 text-blue-100 ring-1 ring-[#4E6BFF]/40"
                />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#172554] bg-[#4E6BFF] text-white shadow-sm transition group-hover:bg-[#627FFF]"
                >
                  <Camera className="h-2.5 w-2.5" />
                </span>
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-white group-hover:text-blue-100">
                  {user?.name || 'Team Member'}
                </p>
                <p className="truncate text-[10px] font-medium text-slate-400">
                  {formatRoleLabel(user?.role)}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                onMobileClose?.();
                void logout();
              }}
              aria-label={t('logout')}
              title={t('logout')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
