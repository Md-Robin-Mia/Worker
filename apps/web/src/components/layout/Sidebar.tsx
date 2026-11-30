'use client';

import React from 'react';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notification-context';
import { BrandLogo } from '@/components/BrandLogo';
import {
  LayoutDashboard,
  Users,
  Newspaper,
  Facebook,
  FileText,
  Video,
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

export function Sidebar({ mobileOpen = false, onMobileClose }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('nav');
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();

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
    { label: t('allVideos'), href: '/submissions/videos', icon: Video },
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
        className="fixed inset-0 z-40 bg-slate-950/55 backdrop-blur-[2px] md:hidden"
      />
    )}
    <aside className={`${mobileOpen ? 'flex' : 'hidden'} fixed inset-y-0 left-0 z-50 h-[100dvh] w-72 max-w-[calc(100vw-2rem)] shrink-0 flex-col border-r border-white/5 bg-[#14213D] text-slate-300 shadow-[8px_0_32px_-18px_rgba(15,23,42,0.55)] transition-transform duration-300 md:sticky md:top-0 md:flex md:h-screen md:w-64 md:translate-x-0`}>
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 py-6">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" />
          <div>
            <h1 className="text-xl font-extrabold leading-none tracking-[-0.055em] text-white">
              News<span className="font-medium">Work</span><span className="ml-0.5 inline-block text-[#A8B5FF]">.</span>
            </h1>
            <p className="text-[9px] text-slate-500 font-bold tracking-[0.2em] uppercase">
              Operations
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={onMobileClose}
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Menu */}
      <nav id="primary-navigation" aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-2 scrollbar-thin scrollbar-thumb-slate-700">
        {navItems.map((item) => {
          if (item.role && user && !item.role.includes(user.role)) {
            return null;
          }

          const isActive = pathname.includes(item.href);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onMobileClose}
              className={`flex items-center justify-between px-3.5 py-3 rounded-xl text-[13px] font-semibold transition-all duration-200 border ${
                isActive
                  ? 'bg-[#4E6BFF]/20 text-white border-[#8FA5FF]/25 shadow-inner shadow-black/10'
                  : 'text-slate-400 border-transparent hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-[18px] h-[18px] ${isActive ? 'text-[#B9C8FF]' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                    isActive ? 'bg-[#B9C8FF] text-[#14213D]' : 'bg-rose-500 text-white'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}

        {/* Sign Out Link */}
        <button
          onClick={() => {
            onMobileClose?.();
            void logout();
          }}
          className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-[13px] font-semibold text-slate-400 hover:text-rose-300 hover:bg-rose-400/10 transition-colors mt-2"
        >
          <LogOut className="w-[18px] h-[18px] text-slate-500" />
          <span>{t('logout')}</span>
        </button>
      </nav>

      <div className="p-3 pt-2">
        <button
          onClick={toggleLanguage}
          className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left text-xs font-semibold text-slate-300 transition hover:border-white/15 hover:bg-white/[0.08] hover:text-white"
        >
          <Globe className="h-4 w-4 text-[#AFC0FF]" />
          <span>{locale === 'en' ? 'English' : 'বাংলা'}</span>
          <span className="ml-auto rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold text-blue-100">
            {locale === 'en' ? 'বাংলা' : 'English'}
          </span>
        </button>
      </div>
    </aside>
    </>
  );
}
