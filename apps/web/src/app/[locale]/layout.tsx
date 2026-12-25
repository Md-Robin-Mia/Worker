import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Manrope, Noto_Sans_Bengali } from 'next/font/google';
import { routing } from '@/i18n/routing';
import { AuthProvider } from '@/lib/auth-context';
import { NotificationProvider } from '@/lib/notification-context';
import { AppBootSplash } from '@/components/layout/AppBootSplash';
import '../globals.css';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

const notoSansBengali = Noto_Sans_Bengali({
  subsets: ['bengali', 'latin'],
  variable: '--font-noto-sans-bengali',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NewsWork Manager - Employee Work Management Platform',
  description: 'Production-ready employee work management platform for news publishing and video submissions',
  icons: {
    icon: '/favicon-192x192.png',
    apple: '/favicon-192x192.png',
  },
};

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as any)) {
    notFound();
  }

  const messages = await getMessages();

  return (
    <html lang={locale}>
      <body className={`${manrope.variable} ${notoSansBengali.variable} min-h-screen text-[#101F40]`}>
        <AppBootSplash />
        <NextIntlClientProvider messages={messages}>
          <AuthProvider>
            <NotificationProvider>{children}</NotificationProvider>
          </AuthProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

