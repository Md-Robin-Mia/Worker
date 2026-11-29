'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, getApiBaseUrl } from '@/lib/api';
import { BarChart3, Download, Printer, Filter, Calendar, Newspaper, Facebook } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export default function ReportsPage() {
  const [reportData, setReportData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/reports').then((res) => {
      if (res.success && res.data) setReportData(res.data);
      setLoading(false);
    });
  }, []);

  const handleDownloadCSV = async () => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    const res = await fetch(`${getApiBaseUrl()}/reports/export`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'newswork-report.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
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

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Reports & Analytics"
        description="Export organization productivity logs, department metrics, and audit summaries."
        eyebrow="Insights & exports"
        icon={BarChart3}
      >
          <button
            onClick={handleDownloadCSV}
            className="flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs font-bold text-[#343182] shadow-sm transition-colors hover:bg-indigo-50"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handlePrint}
            className="flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/20"
          >
            <Printer className="w-4 h-4" />
            <span>Print Report</span>
          </button>
      </PageHero>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[26px] border border-white/20 bg-gradient-to-br from-[#343182] to-[#5574FF] p-5 text-white shadow-lg shadow-indigo-500/15">
          <p className="text-xs font-bold uppercase text-indigo-100">Total Work Submissions</p>
          <h3 className="mt-1 text-2xl font-extrabold text-white">{summary.totalWorks.toLocaleString()}</h3>
        </div>
        <div className="rounded-[26px] border border-white/20 bg-gradient-to-br from-[#2479E8] to-[#36B6D8] p-5 text-white shadow-lg shadow-blue-500/15">
          <p className="text-xs font-bold uppercase text-blue-50">Total Approved News</p>
          <h3 className="mt-1 text-2xl font-extrabold text-white">{summary.totalNews.toLocaleString()}</h3>
        </div>
        <div className="rounded-[26px] border border-white/20 bg-gradient-to-br from-[#9865FF] to-[#6D42D8] p-5 text-white shadow-lg shadow-purple-500/15">
          <p className="text-xs font-bold uppercase text-purple-50">Total Approved Videos</p>
          <h3 className="mt-1 text-2xl font-extrabold text-white">{summary.totalVideos.toLocaleString()}</h3>
        </div>
        <div className="rounded-[26px] border border-white/20 bg-gradient-to-br from-[#FB4568] to-[#D62F67] p-5 text-white shadow-lg shadow-rose-500/15">
          <p className="text-xs font-bold uppercase text-rose-50">Revoked Submissions</p>
          <h3 className="mt-1 text-2xl font-extrabold text-white">{summary.revokedCount.toLocaleString()}</h3>
        </div>
      </div>

      {/* Breakdown Tables */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="rounded-[26px] border border-white bg-white p-5 shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#343182] to-[#5574FF] text-white shadow-md shadow-indigo-500/20">
              <Newspaper className="h-5 w-5" />
            </span>
            <h3 className="text-sm font-bold text-slate-800">News Publications by Category</h3>
          </div>
          <div className="space-y-3 text-xs">
            {(!reportData?.newsByCategory || reportData.newsByCategory.length === 0) ? (
              <p className="rounded-2xl bg-gradient-to-r from-indigo-50 to-blue-50 p-4 text-center font-medium text-indigo-700">
                No published news data recorded yet.
              </p>
            ) : (
              reportData.newsByCategory.map((item: any) => (
                <div key={item._id} className="flex items-center justify-between rounded-xl border border-indigo-100 bg-gradient-to-r from-indigo-50/80 to-white px-3 py-2.5">
                  <span className="font-semibold text-slate-700">{item._id || 'General'}</span>
                  <span className="rounded-full bg-gradient-to-r from-[#343182] to-[#5574FF] px-3 py-1 font-extrabold text-white">
                    {item.count} Articles
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-[26px] border border-white bg-white p-5 shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1877F2] to-[#8B5CF6] text-white shadow-md shadow-blue-500/20">
              <Facebook className="h-5 w-5" />
            </span>
            <h3 className="text-sm font-bold text-slate-800">Facebook Videos by Category</h3>
          </div>
          <div className="space-y-3 text-xs">
            {(!reportData?.videosByCategory || reportData.videosByCategory.length === 0) ? (
              <p className="rounded-2xl bg-gradient-to-r from-blue-50 to-purple-50 p-4 text-center font-medium text-blue-700">
                No published video data recorded yet.
              </p>
            ) : (
              reportData.videosByCategory.map((item: any) => (
                <div key={item._id} className="flex items-center justify-between rounded-xl border border-purple-100 bg-gradient-to-r from-blue-50/80 to-white px-3 py-2.5">
                  <span className="font-semibold text-slate-700">{item._id || 'News'}</span>
                  <span className="rounded-full bg-gradient-to-r from-[#1877F2] to-[#8B5CF6] px-3 py-1 font-extrabold text-white">
                    {item.count} Videos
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

