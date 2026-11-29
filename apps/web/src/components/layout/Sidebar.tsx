'use client';

import React from 'react';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@/lib/auth-context';
import { useNotifications } from '@/lib/notification-context';
import {
  LayoutDashboard,
  Users,
  Newspaper,
  Facebook,
  FileText,
  Video,
  TrendingUp,
  BarChart3,
  Bell,
  History,
  Settings,
  LogOut,
  Sparkles,
  Globe,
} from 'lucide-react';

interface SidebarProps {
  collapsed?: boolean;
}

export function Sidebar({ collapsed }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('nav');
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();

  const toggleLanguage = () => {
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
    <aside className="w-64 bg-[#0F172A] text-slate-300 flex flex-col h-screen select-none sticky top-0 shrink-0 z-30 border-r border-white/5 shadow-[8px_0_32px_-18px_rgba(15,23,42,0.55)]">
      {/* Brand Header */}
      <div className="px-5 py-6">
        <div className="flex items-center gap-3">
          <img
            src="/newswork-logo.svg"
            alt="NewsWork"
            className="h-11 w-11 rounded-2xl shadow-lg shadow-teal-950/40 ring-1 ring-white/15"
          />
          <div>
            <h1 className="font-black text-xl tracking-tight text-white">
              NewsWork<span className="text-[#5EEAD4]">.</span>
            </h1>
            <p className="text-[9px] text-slate-500 font-bold tracking-[0.2em] uppercase">
              Operations
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-1 scrollbar-thin scrollbar-thumb-slate-700">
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
              className={`flex items-center justify-between px-3.5 py-3 rounded-xl text-[13px] font-semibold transition-all duration-200 border ${
                isActive
                  ? 'bg-white/10 text-white border-white/10 shadow-inner shadow-black/10'
                  : 'text-slate-400 border-transparent hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center gap-3">
                <Icon className={`w-[18px] h-[18px] ${isActive ? 'text-[#5EEAD4]' : 'text-slate-500'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                    isActive ? 'bg-[#5EEAD4] text-[#0F172A]' : 'bg-rose-500 text-white'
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
          onClick={() => logout()}
          className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-[13px] font-semibold text-slate-400 hover:text-rose-300 hover:bg-rose-400/10 transition-colors mt-2"
        >
          <LogOut className="w-[18px] h-[18px] text-slate-500" />
          <span>{t('logout')}</span>
        </button>
      </nav>

      {/* Bottom Pro Card (Matching Reference Design) */}
      <div className="space-y-3 p-3 pt-2">
        <button
          onClick={toggleLanguage}
          className="flex w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left text-xs font-semibold text-slate-300 transition hover:border-white/15 hover:bg-white/[0.08] hover:text-white"
        >
          <Globe className="h-4 w-4 text-indigo-300" />
          <span>{locale === 'en' ? 'English' : 'বাংলা'}</span>
          <span className="ml-auto rounded-md bg-white/10 px-2 py-1 text-[10px] font-bold text-indigo-200">
            {locale === 'en' ? 'বাংলা' : 'English'}
          </span>
        </button>
        <div className="bg-gradient-to-br from-[#134E4A] via-[#115E59] to-[#0D9488] rounded-2xl p-4 text-white border border-white/10 relative overflow-hidden">
          <div className="absolute -top-8 -right-8 w-24 h-24 bg-[#2DD4BF]/20 rounded-full blur-xl pointer-events-none" />
          
          <div className="relative w-9 h-9 bg-white/10 backdrop-blur-md rounded-xl flex items-center justify-center mb-3 border border-white/10">
            <Sparkles className="w-4 h-4 text-[#5EEAD4]" />
          </div>

          <h4 className="font-bold text-sm text-white leading-tight">NewsWork Pro</h4>
          <p className="text-[10px] text-slate-300/75 mt-1 mb-3 font-medium">Your newsroom, in sync</p>

          <div className="w-full py-2 bg-white/10 text-indigo-100 font-bold text-[10px] rounded-lg border border-white/10 flex items-center gap-2 px-2.5 cursor-default">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.7)]" />
            <span>Workspace active</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
