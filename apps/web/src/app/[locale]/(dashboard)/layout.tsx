'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from '@/i18n/routing';
import { useAuth } from '@/lib/auth-context';
import { Sidebar } from '@/components/layout/Sidebar';
import { BrandLogo } from '@/components/BrandLogo';
import { TargetMissPosterModal } from '@/components/targets/TargetMissPosterModal';
import { ProfileModalProvider } from '@/components/profile/ProfileModalContext';
import { ProfileAvatarModal } from '@/components/profile/ProfileAvatarModal';
import { UserAvatar } from '@/components/profile/UserAvatar';
import { Camera, Menu } from 'lucide-react';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!mobileMenuOpen) return;

    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };

    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [mobileMenuOpen]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-[#4E6BFF] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-500 font-semibold tracking-wide">Loading NewsWork...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <ProfileModalProvider openProfileModal={() => setProfileModalOpen(true)}>
      <div className="flex min-h-screen">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onMobileClose={() => setMobileMenuOpen(false)}
        />
        <div className="flex-1 flex flex-col min-w-0">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-indigo-100/80 bg-white/80 px-4 shadow-sm backdrop-blur-xl md:hidden">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                aria-expanded={mobileMenuOpen}
                aria-controls="primary-navigation"
                onClick={() => setMobileMenuOpen(true)}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0 shrink-0">
                <BrandLogo />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              aria-label="Edit profile photo"
              title="Edit profile photo"
              className="relative shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4E6BFF]"
            >
              <UserAvatar
                src={user.avatarUrl}
                name={user.name}
                className="h-9 w-9 text-xs ring-2 ring-indigo-200/80 shadow-sm"
                fallbackClassName="bg-gradient-to-br from-[#172554] via-[#2D49D8] to-[#4E6BFF] text-white"
              />
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-white bg-[#2D49D8] text-white shadow-sm"
              >
                <Camera className="h-2.5 w-2.5" />
              </span>
            </button>
          </header>
          <main className="min-w-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5 sm:py-5 lg:px-8 lg:py-7">
            {children}
          </main>
        </div>
        <TargetMissPosterModal />
        <ProfileAvatarModal
          open={profileModalOpen}
          onClose={() => setProfileModalOpen(false)}
        />
      </div>
    </ProfileModalProvider>
  );
}
