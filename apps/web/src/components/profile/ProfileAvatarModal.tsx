'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { validateAvatarValue } from '@newswork/shared';
import { apiRequest } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { optimizeAvatarImageFile } from '@/lib/avatar-client';
import { UserAvatar } from './UserAvatar';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Link2,
  Loader2,
  Trash2,
  Upload,
  UserRoundCog,
  X,
} from 'lucide-react';

interface ProfileAvatarModalProps {
  open: boolean;
  onClose: () => void;
  onSaved?: (message: string) => void;
}

function formatRoleLabel(role?: string): string {
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'MANAGER') return 'Manager';
  return 'Worker';
}

export function ProfileAvatarModal({ open, onClose, onSaved }: ProfileAvatarModalProps) {
  const t = useTranslations('profile');
  const { user, refreshUser, updateAuthUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [showUrlField, setShowUrlField] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedSuccess, setSavedSuccess] = useState('');

  useEffect(() => {
    if (!open || !user) return;
    setName(user.name || '');
    const initialAvatar = user.avatarUrl || '';
    setAvatarUrl(initialAvatar);
    setUrlInput(initialAvatar.startsWith('http') ? initialAvatar : '');
    setShowUrlField(false);
    setError('');
    setSavedSuccess('');
  }, [open, user]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open || !user) return null;

  const handleSelectedFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setSavedSuccess('');
    setProcessingImage(true);
    try {
      const optimized = await optimizeAvatarImageFile(file);
      setAvatarUrl(optimized);
      setUrlInput('');
      setShowUrlField(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('uploadFailed'));
    } finally {
      setProcessingImage(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleApplyUrl = () => {
    setError('');
    setSavedSuccess('');
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setAvatarUrl('');
      return;
    }
    const validation = validateAvatarValue(trimmed);
    if (!validation.valid) {
      setError(validation.error || t('invalidUrl'));
      return;
    }
    setAvatarUrl(validation.value);
  };

  const handleRemovePhoto = () => {
    setError('');
    setSavedSuccess('');
    setAvatarUrl('');
    setUrlInput('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSavedSuccess('');

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError(t('validationName'));
      return;
    }

    const effectiveAvatar =
      showUrlField && urlInput.trim() !== '' && urlInput.trim() !== avatarUrl
        ? urlInput.trim()
        : avatarUrl;

    const validation = validateAvatarValue(effectiveAvatar);
    if (!validation.valid) {
      setError(validation.error || t('invalidUrl'));
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest('/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: trimmedName,
          avatarUrl: validation.value,
        }),
      });

      if (res.success && res.data) {
        updateAuthUser({
          ...user,
          name: res.data.name || trimmedName,
          avatarUrl: res.data.avatarUrl ?? validation.value,
        });
        await refreshUser();
        window.dispatchEvent(new CustomEvent('newswork:profile-updated'));
        const msg = t('savedSuccess');
        setSavedSuccess(msg);
        onSaved?.(msg);
        setTimeout(() => {
          onClose();
        }, 450);
      } else {
        setError(res.message || t('saveFailed'));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-avatar-modal-title"
      onClick={() => {
        if (!saving) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
      >
        {/* Frosted Navy-Indigo Header */}
        <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-5 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
          />
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                <UserRoundCog className="h-5 w-5" />
              </span>
              <div>
                <h2 id="profile-avatar-modal-title" className="text-base font-extrabold text-white">
                  {t('modalTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-blue-100/90">{t('modalSubtitle')}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label={t('closeModal')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/25 bg-white/15 text-white transition hover:bg-white/25 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 bg-gradient-to-b from-[#EEF2FF]/65 via-white to-[#EEF2FF]/35 p-6"
        >
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          {savedSuccess && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{savedSuccess}</span>
            </div>
          )}

          {/* Circular Preview + Quick Identity */}
          <div className="flex flex-col items-center rounded-2xl border border-white/90 bg-white/85 p-5 shadow-[0_8px_22px_-12px_rgba(45,73,216,0.16)] backdrop-blur-md">
            <div className="relative">
              <UserAvatar
                src={avatarUrl}
                name={name || user.name}
                className="h-24 w-24 text-2xl ring-4 ring-indigo-100 shadow-lg"
                fallbackClassName="border-2 border-indigo-200 bg-gradient-to-br from-[#172554] via-[#2D49D8] to-[#4E6BFF] text-white"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={processingImage || saving}
                aria-label={t('uploadPhoto')}
                className="absolute -bottom-1 -right-1 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border-2 border-white bg-[#2D49D8] text-white shadow-md transition hover:bg-[#1E3A8A] disabled:opacity-60"
              >
                {processingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            <p className="mt-3 text-sm font-extrabold text-slate-900">{name || user.name}</p>
            <p className="text-[11px] font-medium text-slate-500">
              {formatRoleLabel(user.role)} · {user.email}
            </p>
          </div>

          {/* Drag-and-Drop / Upload Control */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              void handleSelectedFile(file);
            }}
            className={`rounded-2xl border-2 border-dashed p-4 text-center transition ${
              isDragging
                ? 'border-[#4E6BFF] bg-indigo-50/90'
                : 'border-indigo-200/80 bg-white/80 hover:border-[#4E6BFF]/70'
            }`}
          >
            <input
              ref={fileInputRef}
              id="profile-avatar-file-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              aria-label={t('uploadPhoto')}
              onChange={(e) => void handleSelectedFile(e.target.files?.[0])}
              className="sr-only"
            />
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={processingImage || saving}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-3.5 text-xs font-bold text-white shadow-sm transition hover:from-[#233DBB] hover:to-[#3E58E5] disabled:opacity-60"
              >
                {processingImage ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{t('uploadPhoto')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowUrlField((prev) => !prev)}
                disabled={saving}
                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-bold text-[#2D49D8] transition hover:bg-indigo-50"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>{t('useImageUrl')}</span>
              </button>

              {avatarUrl && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  disabled={saving}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('removePhoto')}</span>
                </button>
              )}
            </div>
            <p className="mt-2 text-[11px] font-medium text-slate-500">{t('uploadHint')}</p>
          </div>

          {showUrlField && (
            <div className="rounded-xl border border-indigo-100 bg-white/90 p-3">
              <label
                htmlFor="profile-avatar-url-input"
                className="mb-1.5 block text-xs font-bold text-slate-700"
              >
                {t('imageUrlLabel')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="profile-avatar-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://example.com/photo.jpg"
                  className="h-9 min-w-0 flex-1 rounded-xl border border-indigo-100 bg-[#F8FAFF] px-3 text-xs text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:bg-white focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
                <button
                  type="button"
                  onClick={handleApplyUrl}
                  className="h-9 shrink-0 cursor-pointer rounded-xl border border-indigo-200 bg-indigo-50 px-3 text-xs font-bold text-[#2D49D8] transition hover:bg-indigo-100"
                >
                  {t('applyUrl')}
                </button>
              </div>
            </div>
          )}

          {/* Display Name */}
          <div>
            <label
              htmlFor="profile-name-input"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              {t('displayNameLabel')}
            </label>
            <input
              id="profile-name-input"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-10 w-full rounded-xl border border-indigo-100 bg-white px-3.5 text-xs font-semibold text-slate-900 outline-none transition focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-indigo-100/80 pt-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-10 cursor-pointer rounded-xl border border-slate-200 bg-white px-4 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={saving || processingImage}
              className="h-10 cursor-pointer rounded-xl bg-gradient-to-r from-[#2D49D8] to-[#4E6BFF] px-5 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(45,73,216,0.6)] transition hover:from-[#233DBB] hover:to-[#3E58E5] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? t('saving') : t('saveProfile')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
