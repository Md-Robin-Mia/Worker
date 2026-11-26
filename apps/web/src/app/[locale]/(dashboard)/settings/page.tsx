'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from '@/i18n/routing';
import { useAuth } from '@/lib/auth-context';
import { apiRequest } from '@/lib/api';
import { Settings, Clock, Globe, Shield, Save, CheckCircle, AlertCircle } from 'lucide-react';

export default function SettingsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [defaultNewsTarget, setDefaultNewsTarget] = useState(10);
  const [defaultVideoTarget, setDefaultVideoTarget] = useState(5);
  const [timezone, setTimezone] = useState('Asia/Dhaka');
  const [autoApproval, setAutoApproval] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (user && user.role === 'WORKER') {
      router.push('/dashboard');
    }
  }, [user, router]);

  useEffect(() => {
    apiRequest('/settings')
      .then((res) => {
        if (res.success && res.data) {
          if (res.data.defaultNewsTarget !== undefined) setDefaultNewsTarget(res.data.defaultNewsTarget);
          if (res.data.defaultVideoTarget !== undefined) setDefaultVideoTarget(res.data.defaultVideoTarget);
          if (res.data.autoApproval !== undefined) setAutoApproval(res.data.autoApproval);
          if (res.data.timezone) setTimezone(res.data.timezone);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);

    try {
      const res = await apiRequest('/settings', {
        method: 'PUT',
        body: JSON.stringify({
          defaultNewsTarget,
          defaultVideoTarget,
          autoApproval,
          timezone,
        }),
      });

      if (res.success) {
        setFeedback({
          type: 'success',
          message: 'System settings saved and applied to database successfully!',
        });
      } else {
        setFeedback({
          type: 'error',
          message: res.message || 'Failed to save settings.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An error occurred while saving.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">System Configuration</h1>
        <p className="text-sm text-slate-500 mt-0.5">Manage operational parameters, timezone boundaries, and target presets</p>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between shadow-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle className="w-4 h-4 text-emerald-600" /> : <AlertCircle className="w-4 h-4 text-red-600" />}
            <span>{feedback.message}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="p-1 hover:opacity-70">✕</button>
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-[#E5E9F2] shadow-sm p-6 space-y-6">
        <div>
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
            <Clock className="w-4 h-4 text-[#4E6BFF]" />
            <span>Timezone & Daily Target Boundaries</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">System Timezone</label>
              <input
                type="text"
                disabled
                value={timezone}
                className="w-full px-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-mono text-slate-700 cursor-not-allowed"
              />
              <p className="text-[11px] text-slate-400 mt-1">Configured strictly to UTC+6 (Asia/Dhaka) for daily target cycles.</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Instant Approval Mode</label>
              <div className="flex items-center gap-2 mt-2">
                <input
                  type="checkbox"
                  id="autoApprove"
                  checked={autoApproval}
                  onChange={(e) => setAutoApproval(e.target.checked)}
                  className="w-4 h-4 text-[#4E6BFF] rounded focus:ring-0 cursor-pointer"
                />
                <label htmlFor="autoApprove" className="text-xs font-semibold text-slate-700 cursor-pointer">
                  Automatic Instant Approval on Valid Submissions
                </label>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Submissions immediately count towards targets without waiting in a manual review queue.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-100">
          <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
            <Shield className="w-4 h-4 text-[#16B981]" />
            <span>Default Target Presets</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Daily News Target</label>
              <input
                type="number"
                min="0"
                value={defaultNewsTarget}
                onChange={(e) => setDefaultNewsTarget(Number(e.target.value))}
                className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF]"
              />
              <p className="text-[11px] text-slate-400 mt-1">Default number of articles assigned to newly created workers.</p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Default Daily Video Target</label>
              <input
                type="number"
                min="0"
                value={defaultVideoTarget}
                onChange={(e) => setDefaultVideoTarget(Number(e.target.value))}
                className="w-full px-3 py-2 border rounded-xl text-xs outline-none focus:border-[#4E6BFF]"
              />
              <p className="text-[11px] text-slate-400 mt-1">Default number of video uploads assigned to newly created workers.</p>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            disabled={isSaving}
            className="px-5 py-2.5 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm transition-all active:scale-[0.98] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{isSaving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

