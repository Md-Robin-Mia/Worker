'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, getApiBaseUrl } from '@/lib/api';
import {
  BarChart3,
  Download,
  Printer,
  Newspaper,
  Facebook,
  FileCheck2,
  Ban,
  AlertCircle,
  X,
} from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export default function ReportsPage() {
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest('/reports')
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) setReportData(res.data);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadCSV = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
      const res = await fetch(`${getApiBaseUrl()}/reports/export`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) {
        setExportError(`Export failed (HTTP ${res.status}). Please try again.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'newswork-report.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setExportError(err?.message || 'Failed to download CSV report.');
    } finally {
      setIsExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const summary = reportData?.summary || {
    totalWorks: 0,
    totalNews: 0,
    totalVideos: 0,
    revokedCount: 0,
  };

  const summaryCards = [
    {
      label: 'Total Work Submissions',
      value: summary.totalWorks,
      icon: FileCheck2,
      gradient: 'from-[#172554] via-[#24418C] to-[#4E6BFF] shadow-blue-900/15',
    },
    {
      label: 'Total Approved News',
      value: summary.totalNews,
      icon: Newspaper,
      gradient: 'from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20',
    },
    {
      label: 'Total Approved Videos',
      value: summary.totalVideos,
      icon: Facebook,
      gradient: 'from-[#8B5CF6] via-[#7C3AED] to-[#6D28D9] shadow-purple-500/20',
    },
    {
      label: 'Revoked Submissions',
      value: summary.revokedCount,
      icon: Ban,
      gradient: 'from-[#F43F5E] via-[#E11D48] to-[#BE123C] shadow-rose-500/20',
    },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Reports & Analytics"
        description="Export organization productivity logs, department metrics, and audit summaries."
        eyebrow="Insights & exports"
        icon={BarChart3}
      >
        <button
          type="button"
          onClick={handleDownloadCSV}
          disabled={isExporting}
          className="flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 disabled:opacity-60 whitespace-nowrap"
        >
          <Download className="h-4 w-4" />
          <span>{isExporting ? 'Exporting...' : 'Export CSV'}</span>
        </button>
        <button
          type="button"
          onClick={handlePrint}
          className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 whitespace-nowrap"
        >
          <Printer className="h-4 w-4" />
          <span>Print Report</span>
        </button>
      </PageHero>

      {exportError && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            {exportError}
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setExportError(null)}
            className="rounded-lg p-1 hover:bg-rose-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`relative overflow-hidden rounded-[22px] border border-white/15 bg-gradient-to-br p-4 text-white shadow-lg sm:p-5 ${card.gradient}`}
            >
              <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
              <div className="relative flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white/90">{card.label}</span>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/15 text-white">
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                {loading ? '—' : Number(card.value || 0).toLocaleString()}
              </p>
            </div>
          );
        })}
      </div>

      {/* Breakdown Tables */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-4px_rgba(20,33,61,0.06)] sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
              <Newspaper className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">News Publications by Category</h2>
              <p className="text-[11px] text-slate-500">Approved article count per beat</p>
            </div>
          </div>
          <div className="space-y-2.5 text-xs">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />
              ))
            ) : !reportData?.newsByCategory || reportData.newsByCategory.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center font-medium text-slate-500">
                No published news data recorded yet.
              </p>
            ) : (
              reportData.newsByCategory.map((item: any) => (
                <div
                  key={item._id || 'general'}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                >
                  <span className="font-semibold text-slate-800">{item._id || 'General'}</span>
                  <span className="font-extrabold tabular-nums text-[#4E6BFF]">
                    {Number(item.count || 0).toLocaleString()} Articles
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_2px_10px_-4px_rgba(20,33,61,0.06)] sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-sky-100 bg-sky-50 text-sky-600">
              <Facebook className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900">Facebook Videos by Category</h2>
              <p className="text-[11px] text-slate-500">Approved video count per category</p>
            </div>
          </div>
          <div className="space-y-2.5 text-xs">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-11 animate-pulse rounded-xl bg-slate-100" />
              ))
            ) : !reportData?.videosByCategory || reportData.videosByCategory.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center font-medium text-slate-500">
                No published video data recorded yet.
              </p>
            ) : (
              reportData.videosByCategory.map((item: any) => (
                <div
                  key={item._id || 'news'}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                >
                  <span className="font-semibold text-slate-800">{item._id || 'News'}</span>
                  <span className="font-extrabold tabular-nums text-sky-700">
                    {Number(item.count || 0).toLocaleString()} Videos
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
