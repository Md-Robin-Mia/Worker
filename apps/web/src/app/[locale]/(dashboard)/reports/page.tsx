'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest, getApiBaseUrl } from '@/lib/api';
import { BarChart3, Download, Printer, Filter, Calendar } from 'lucide-react';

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
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports & Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Export organization productivity logs, department metrics, and audit summaries.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handleDownloadCSV}
            className="px-3.5 py-2 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white text-xs font-bold rounded-lg flex items-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handlePrint}
            className="px-3.5 py-2 bg-white border border-[#E5E9F2] hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg flex items-center gap-2 shadow-sm"
          >
            <Printer className="w-4 h-4" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-[#E5E9F2] shadow-sm">
          <p className="text-xs text-slate-400 font-bold uppercase">Total Work Submissions</p>
          <h3 className="text-2xl font-extrabold text-slate-900 mt-1">{summary.totalWorks.toLocaleString()}</h3>
        </div>
        <div className="bg-white rounded-2xl p-5 border border-[#E5E9F2] shadow-sm">
          <p className="text-xs text-slate-400 font-bold uppercase">Total Approved News</p>
          <h3 className="text-2xl font-extrabold text-[#4E6BFF] mt-1">{summary.totalNews.toLocaleString()}</h3>
        </div>
        <div className="bg-white rounded-2xl p-5 border border-[#E5E9F2] shadow-sm">
          <p className="text-xs text-slate-400 font-bold uppercase">Total Approved Videos</p>
          <h3 className="text-2xl font-extrabold text-[#8B5CF6] mt-1">{summary.totalVideos.toLocaleString()}</h3>
        </div>
        <div className="bg-white rounded-2xl p-5 border border-[#E5E9F2] shadow-sm">
          <p className="text-xs text-slate-400 font-bold uppercase">Revoked Submissions</p>
          <h3 className="text-2xl font-extrabold text-[#EF4444] mt-1">{summary.revokedCount.toLocaleString()}</h3>
        </div>
      </div>

      {/* Breakdown Tables */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm p-5">
          <h3 className="font-bold text-slate-800 text-sm mb-4">News Publications by Category</h3>
          <div className="space-y-3 text-xs">
            {(!reportData?.newsByCategory || reportData.newsByCategory.length === 0) ? (
              <p className="text-slate-400 py-4 text-center">No published news data recorded yet.</p>
            ) : (
              reportData.newsByCategory.map((item: any) => (
                <div key={item._id} className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-semibold text-slate-700">{item._id || 'General'}</span>
                  <span className="font-extrabold text-slate-900">{item.count} Articles</span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm p-5">
          <h3 className="font-bold text-slate-800 text-sm mb-4">Facebook Videos by Category</h3>
          <div className="space-y-3 text-xs">
            {(!reportData?.videosByCategory || reportData.videosByCategory.length === 0) ? (
              <p className="text-slate-400 py-4 text-center">No published video data recorded yet.</p>
            ) : (
              reportData.videosByCategory.map((item: any) => (
                <div key={item._id} className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="font-semibold text-slate-700">{item._id || 'News'}</span>
                  <span className="font-extrabold text-slate-900">{item.count} Videos</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

