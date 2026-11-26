'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Link } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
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
} from 'lucide-react';

interface SidebarProps {
  collapsed?: boolean;
}

export function Sidebar({ collapsed }: SidebarProps) {
  const pathname = usePathname();
  const t = useTranslations('nav');
  const tBrand = useTranslations('brand');
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();

  const navItems = [
    { label: t('dashboard'), href: '/dashboard', icon: LayoutDashboard },
    { label: t('manageWorkers'), href: '/workers', icon: Users, role: ['SUPER_ADMIN', 'MANAGER'] },
    { label: t('newspapers'), href: '/newspapers', icon: Newspaper },
    { label: t('facebookPages'), href: '/facebook-pages', icon: Facebook },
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
    <aside className="w-64 bg-white text-slate-700 flex flex-col h-screen select-none sticky top-0 shrink-0 z-30 border-r border-slate-100 shadow-[2px_0_15px_rgba(0,0,0,0.02)]">
      {/* Brand Header */}
      <div className="p-6 pb-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <h1 className="font-black text-2xl tracking-tight text-slate-900">
            NewsWork<span className="text-[#4E6BFF]">.</span>
          </h1>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 overflow-y-auto px-4 py-2 space-y-1.5 scrollbar-thin scrollbar-thumb-slate-200">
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
              className={`flex items-center justify-between px-4 py-3 rounded-2xl text-sm font-bold transition-all duration-200 ${
                isActive
                  ? 'bg-[#4E6BFF] text-white shadow-md shadow-blue-500/25'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50/90'
              }`}
            >
              <div className="flex items-center gap-3.5">
                <Icon className={`w-5 h-5 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </div>
              {item.badge && (
                <span
                  className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                    isActive ? 'bg-white text-[#4E6BFF]' : 'bg-[#EF4444] text-white'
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
          className="w-full flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-bold text-slate-500 hover:text-red-600 hover:bg-red-50/60 transition-colors mt-2"
        >
          <LogOut className="w-5 h-5 text-slate-400" />
          <span>{t('logout')}</span>
        </button>
      </nav>

      {/* Bottom Pro Card (Matching Reference Design) */}
      <div className="p-4 pt-2">
        <div className="bg-gradient-to-br from-[#4E6BFF] via-[#5C72FF] to-[#6C5CE7] rounded-3xl p-5 text-white shadow-xl shadow-blue-500/20 relative overflow-hidden text-center">
          <div className="absolute -top-8 -right-8 w-24 h-24 bg-white/10 rounded-full blur-xl pointer-events-none" />
          
          <div className="w-11 h-11 bg-white/20 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center mb-3 shadow-inner">
            <span className="font-black text-white text-base">N.</span>
          </div>

          <h4 className="font-bold text-base text-white leading-tight">NewsWork Pro</h4>
          <p className="text-[11px] text-blue-100/80 mt-1 mb-4 font-medium">Real-time database live</p>

          <div className="w-full py-2 bg-white text-[#4E6BFF] font-extrabold text-xs rounded-xl shadow-md flex items-center justify-center gap-1.5 cursor-default">
            <Sparkles className="w-3.5 h-3.5 text-[#4E6BFF]" />
            <span>Active Pro</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
