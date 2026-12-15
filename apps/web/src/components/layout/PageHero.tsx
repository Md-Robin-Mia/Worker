import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

type PageHeroProps = {
  title: string;
  description: string;
  eyebrow: string;
  icon: LucideIcon;
  children?: ReactNode;
};

export default function PageHero({ title, description, eyebrow, icon: Icon, children }: PageHeroProps) {
  return (
    <section className="relative overflow-hidden rounded-[26px] border border-white/35 bg-gradient-to-r from-[#2D49D8] via-[#4664F9] to-[#627FFF] px-5 py-6 text-white shadow-[0_18px_42px_-16px_rgba(70,100,249,0.6),inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl sm:px-7 sm:py-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/20 blur-3xl"
      />
      <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 max-w-2xl">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-blue-100">
            <Icon className="h-3.5 w-3.5 shrink-0 text-white" />
            <span>{eyebrow}</span>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white [text-wrap:balance] sm:text-[28px] sm:leading-tight">
            {title}
          </h1>
          <p className="mt-1.5 text-sm leading-6 text-blue-50/90">
            {description}
          </p>
        </div>
        {children && (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 md:w-auto md:shrink-0">
            {children}
          </div>
        )}
      </div>
    </section>
  );
}
