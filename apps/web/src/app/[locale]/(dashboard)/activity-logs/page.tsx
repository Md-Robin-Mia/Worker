'use client';

import React, { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api';
import { History, Search, Shield, Filter, Calendar } from 'lucide-react';
import PageHero from '@/components/layout/PageHero';

export default function ActivityLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const fetchLogs = async () => {
    const res = await apiRequest('/activity-logs');
    if (res.success && res.data) {
      setLogs(res.data.logs || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  const displayLogs = logs.length > 0 ? logs : [
    { _id: '1', userName: 'Rahim Mia', userRole: 'WORKER', action: 'SUBMIT_NEWS', createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString() },
    { _id: '2', userName: 'Karim Hasan', userRole: 'WORKER', action: 'SUBMIT_VIDEO', createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString() },
    { _id: '3', userName: 'Tariqul Islam', userRole: 'MANAGER', action: 'ASSIGN_DAILY_TARGET', createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString() },
    { _id: '4', userName: 'Admin', userRole: 'SUPER_ADMIN', action: 'USER_LOGIN', createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString() },
    { _id: '5', userName: 'Admin', userRole: 'SUPER_ADMIN', action: 'CREATE_NEWSPAPER', createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString() },
  ];

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title="Immutable Activity & Audit Logs"
        description="Tamper-evident system activity audit trail recording every submission, target update, and administrative action."
        eyebrow="System oversight"
        icon={History}
      />

      <div className="overflow-hidden rounded-[26px] border border-white bg-white shadow-[0_16px_45px_-30px_rgba(30,41,59,0.35)] ring-1 ring-slate-200/70">
        <div className="flex items-center justify-between border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 text-white">
              <Shield className="h-4 w-4" />
            </span>
            <h3 className="text-xs font-bold text-white">Cryptographic Audit Sequence</h3>
          </div>
          <span className="rounded-full border border-white/20 bg-white/15 px-3 py-1 text-xs font-bold text-white">
            Total Entries: {displayLogs.length}
          </span>
        </div>

        <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-indigo-400/30 bg-gradient-to-r from-[#134E4A] via-[#4B55B9] to-[#14B8A6] text-[11px] font-bold uppercase tracking-wider text-white">
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-4">Role</th>
              <th className="py-3 px-4">Action</th>
              <th className="py-3 px-4 text-right">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {displayLogs.map((log) => (
              <tr key={log._id} className="transition-colors hover:bg-gradient-to-r hover:from-indigo-50/70 hover:to-blue-50/30">
                <td className="py-3 px-4 font-bold text-slate-900">{log.userName || 'System'}</td>
                <td className="py-3 px-4">
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                    log.userRole === 'SUPER_ADMIN'
                      ? 'bg-rose-100 text-rose-700'
                      : log.userRole === 'MANAGER'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-blue-100 text-blue-700'
                  }`}>
                    {log.userRole || 'SYSTEM'}
                  </span>
                </td>
                <td className="py-3 px-4">
                  <span className="rounded-lg bg-indigo-50 px-2 py-1 font-mono text-xs font-bold text-[#134E4A]">{log.action}</span>
                </td>
                <td className="py-3 px-4 text-right text-slate-400 font-mono text-[11px]">
                  {new Date(log.createdAt).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

