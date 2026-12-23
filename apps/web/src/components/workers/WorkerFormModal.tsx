'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { apiRequest } from '@/lib/api';
import { optimizeAvatarImageFile } from '@/lib/avatar-client';
import { UserAvatar } from '@/components/profile/UserAvatar';
import {
  getMemberDepartmentId,
  type TeamDepartmentRef,
  type TeamMemberRecord,
} from '@/lib/team-directory-utils';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Trash2,
  Upload,
  UserPlus,
  UserRoundCog,
  X,
} from 'lucide-react';

interface WorkerFormModalProps {
  open: boolean;
  editingMember: TeamMemberRecord | null;
  departments: TeamDepartmentRef[];
  canAssignRole: boolean;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function WorkerFormModal({
  open,
  editingMember,
  departments,
  canAssignRole,
  onClose,
  onSaved,
}: WorkerFormModalProps) {
  const t = useTranslations('teamDirectory');
  const isEditing = Boolean(editingMember);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('WORKER');
  const [departmentId, setDepartmentId] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [active, setActive] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingMember) {
      setName(editingMember.name || '');
      setEmail(editingMember.email || '');
      setPhone(editingMember.phone || '');
      setPassword('');
      setRole(editingMember.role || 'WORKER');
      setDepartmentId(getMemberDepartmentId(editingMember));
      setAvatarUrl(editingMember.avatarUrl || '');
      setActive(editingMember.role === 'SUPER_ADMIN' ? true : Boolean(editingMember.active));
    } else {
      setName('');
      setEmail('');
      setPhone('');
      setPassword('Worker@123456');
      setRole('WORKER');
      setDepartmentId('');
      setAvatarUrl('');
      setActive(true);
    }
    setError('');
  }, [open, editingMember]);

  const handlePhotoFileChange = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setProcessingPhoto(true);
    try {
      const optimized = await optimizeAvatarImageFile(file);
      setAvatarUrl(optimized);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setProcessingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPhone = phone.trim();
    const trimmedPassword = password.trim();

    if (trimmedName.length < 2) {
      setError(t('validationName'));
      return;
    }
    if (!trimmedEmail) {
      setError(t('validationEmail'));
      return;
    }
    if (!isEditing && trimmedPassword.length < 6) {
      setError(t('validationPassword'));
      return;
    }
    if (isEditing && trimmedPassword.length > 0 && trimmedPassword.length < 6) {
      setError(t('validationPassword'));
      return;
    }

    setSubmitting(true);
    try {
      if (isEditing && editingMember) {
        const effectiveRole = canAssignRole ? role : editingMember.role;
        const isSuperAdmin =
          editingMember.role === 'SUPER_ADMIN' || effectiveRole === 'SUPER_ADMIN';
        const payload: Record<string, unknown> = {
          name: trimmedName,
          email: trimmedEmail,
          phone: trimmedPhone,
          departmentId: departmentId || null,
          avatarUrl,
          active: isSuperAdmin ? true : active,
        };
        if (canAssignRole) {
          payload.role = role;
        }
        if (trimmedPassword) {
          payload.password = trimmedPassword;
        }

        const res = await apiRequest(`/users/${editingMember.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });

        if (res.success) {
          onSaved(t('updatedSuccess', { name: trimmedName }));
          onClose();
        } else {
          const fieldErrors = res.errors
            ?.map((err: { field?: string; message: string }) =>
              `${err.field ? `${err.field}: ` : ''}${err.message}`,
            )
            .join(', ');
          setError(fieldErrors || res.message || t('saveFailed'));
        }
      } else {
        const resolvedRole = canAssignRole ? role : 'WORKER';
        const payload: Record<string, unknown> = {
          name: trimmedName,
          email: trimmedEmail,
          password: trimmedPassword,
          role: resolvedRole,
          departmentId: departmentId || null,
          active: resolvedRole === 'SUPER_ADMIN' ? true : active,
        };
        if (trimmedPhone) {
          payload.phone = trimmedPhone;
        }
        if (avatarUrl) {
          payload.avatarUrl = avatarUrl;
        }

        const res = await apiRequest('/users', {
          method: 'POST',
          body: JSON.stringify(payload),
        });

        if (res.success) {
          onSaved(t('createdSuccess', { name: trimmedName }));
          onClose();
        } else {
          const fieldErrors = res.errors
            ?.map((err: { field?: string; message: string }) =>
              `${err.field ? `${err.field}: ` : ''}${err.message}`,
            )
            .join(', ');
          setError(fieldErrors || res.message || t('saveFailed'));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('networkError'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="worker-form-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
      >
        {/* Frosted Navy-Indigo Modal Header */}
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-5 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                {isEditing ? <UserRoundCog className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
              </span>
              <div>
                <h2 id="worker-form-modal-title" className="text-base font-extrabold text-white">
                  {isEditing ? t('editMemberTitle') : t('addMemberTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-blue-100/90">
                  {isEditing ? t('editMemberSubtitle') : t('addMemberSubtitle')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              aria-label={t('closeModal')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {/* Profile Photo Picker */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-[#F8FAFF] p-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative shrink-0">
                <UserAvatar
                  src={avatarUrl}
                  name={name || editingMember?.name || 'Member'}
                  className="h-12 w-12 text-sm ring-2 ring-indigo-200/80"
                  fallbackClassName="bg-gradient-to-br from-[#172554] via-[#2D49D8] to-[#4E6BFF] text-white"
                />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-white bg-[#2D49D8] text-white"
                >
                  <Camera className="h-2.5 w-2.5" />
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-800">{t('photoLabel')}</p>
                <p className="truncate text-[11px] text-slate-500">JPG, PNG, WebP, GIF</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                aria-label={t('uploadPhotoBtn')}
                onChange={(e) => void handlePhotoFileChange(e.target.files?.[0])}
                className="sr-only"
              />
              <button
                type="button"
                disabled={processingPhoto || submitting}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 text-[11px] font-bold text-[#2D49D8] transition hover:bg-indigo-50 disabled:opacity-60"
              >
                {processingPhoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{t('uploadPhotoBtn')}</span>
              </button>
              {avatarUrl && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setAvatarUrl('')}
                  aria-label={t('removePhotoBtn')}
                  className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-rose-200 bg-rose-50 px-2 text-rose-700 transition hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="worker-form-name"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {t('fullNameLabel')}
            </label>
            <input
              id="worker-form-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Mahbub Alam"
              className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3.5 text-xs font-medium text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="worker-form-email"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                {t('emailLabel')}
              </label>
              <input
                id="worker-form-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="mahbub@newswork.com"
                className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3.5 text-xs font-medium text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
              />
            </div>

            <div>
              <label
                htmlFor="worker-form-phone"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                {t('phoneLabel')}
              </label>
              <input
                id="worker-form-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+88017..."
                className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3.5 text-xs font-medium tabular-nums text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="worker-form-role"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                {t('roleLabel')}
              </label>
              <select
                id="worker-form-role"
                value={role}
                disabled={isEditing && !canAssignRole}
                onChange={(e) => setRole(e.target.value)}
                className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs font-semibold text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="WORKER">{t('roleWorker')}</option>
                {canAssignRole && <option value="MANAGER">{t('roleManager')}</option>}
                {canAssignRole && <option value="SUPER_ADMIN">{t('roleSuperAdmin')}</option>}
              </select>
            </div>

            <div>
              <label
                htmlFor="worker-form-department"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                {t('departmentLabel')}
              </label>
              <select
                id="worker-form-department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs font-semibold text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
              >
                <option value="">{t('generalDesk')}</option>
                {departments.map((dept) => {
                  const value = dept.id || dept._id || '';
                  return (
                    <option key={value} value={value}>
                      {dept.name}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="worker-form-password"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {isEditing ? t('newPasswordLabel') : t('passwordLabel')}
            </label>
            <input
              id="worker-form-password"
              type="password"
              required={!isEditing}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isEditing ? t('newPasswordPlaceholder') : 'Minimum 6 characters'}
              className="h-10 w-full rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3.5 text-xs font-medium text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
            />
          </div>

          {isEditing && (() => {
            const isSuperAdmin =
              editingMember?.role === 'SUPER_ADMIN' || role === 'SUPER_ADMIN';
            const displayActive = isSuperAdmin ? true : active;
            return (
              <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-[#F8FAFF] px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-900">{t('accountAccessLabel')}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {isSuperAdmin
                      ? t('superAdminAlwaysActive')
                      : displayActive
                        ? t('activeHint')
                        : t('inactiveHint')}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={displayActive}
                  disabled={isSuperAdmin}
                  onClick={() => {
                    if (!isSuperAdmin) setActive((prev) => !prev);
                  }}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold whitespace-nowrap transition ${
                    isSuperAdmin
                      ? 'cursor-not-allowed border-emerald-200 bg-emerald-50 text-emerald-700 opacity-90'
                      : displayActive
                        ? 'cursor-pointer border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'cursor-pointer border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{displayActive ? t('statusActive') : t('statusInactive')}</span>
                </button>
              </div>
            );
          })()}

          <div className="flex items-center justify-end gap-2.5 border-t border-indigo-100/80 pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="h-10 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={submitting || processingPhoto}
              className="h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(45,73,216,0.6)] transition hover:from-[#233DBB] hover:to-[#3E58E5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? t('saving')
                : isEditing
                  ? t('saveChanges')
                  : t('createAccount')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
