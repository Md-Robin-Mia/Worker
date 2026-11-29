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
    <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#1E1C58] via-[#2D2B75] to-[#4E6BFF] p-5 text-white shadow-[0_20px_50px_-25px_rgba(52,49,130,0.65)] sm:p-7">
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full bg-[#9865FF]/30 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 left-1/3 h-48 w-48 rounded-full bg-[#5574FF]/30 blur-3xl" />
      <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-100">
            <Icon className="h-3.5 w-3.5" />
            {eyebrow}
          </div>
          <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-[30px]">{title}</h1>
          <p className="mt-1.5 max-w-3xl text-sm leading-6 text-indigo-100/80">{description}</p>
        </div>
        {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
      </div>
    </section>
  );
}
