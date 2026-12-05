import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Upload,
  Trash2,
  User,
  AlertCircle,
  CheckCircle2,
  ImagePlus,
  RefreshCw,
} from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import SafeImage from '@/components/common/SafeImage';
import { PROFILE_AVATAR_MAX_MB, validateProfileAvatarFile } from '@/lib/uploadClient';

interface ProfilePhotoUploadModalProps {
  open: boolean;
  onClose: () => void;
  currentAvatarUrl: string | null | undefined;
  userName: string;
  language: 'en' | 'bn';
  onUploadFile: (file: File, onProgress: (percent: number) => void) => Promise<void>;
  onRemovePhoto: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ProfilePhotoUploadModal({
  open,
  onClose,
  currentAvatarUrl,
  userName,
  language,
  onUploadFile,
  onRemovePhoto,
}: ProfilePhotoUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Create and clean up object URL whenever selectedFile changes
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [selectedFile]);

  // Reset transient modal state whenever modal opens/closes
  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      setIsDragging(false);
      setUploadProgress(0);
      setErrorMessage(null);
      setStatusMessage(null);
    }
  }, [open]);

  const busy = uploading || removing;
  const activePreviewSrc = previewUrl || (currentAvatarUrl ? String(currentAvatarUrl).trim() : '');
  const hasCurrentAvatar = Boolean(currentAvatarUrl && String(currentAvatarUrl).trim());

  const handleFileSelected = (file: File | null | undefined) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setUploadProgress(0);

    if (!file) return;

    const validationError = validateProfileAvatarFile(file);
    if (validationError) {
      setSelectedFile(null);
      setErrorMessage(
        language === 'bn'
          ? `অবৈধ ফাইল: শুধু JPG, JPEG, PNG বা WEBP ফরম্যাটের সর্বোচ্চ ${PROFILE_AVATAR_MAX_MB} MB ছবি আপলোড করা যাবে।`
          : validationError
      );
      return;
    }

    setSelectedFile(file);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    handleFileSelected(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (busy) return;
    const file = e.dataTransfer.files?.[0];
    handleFileSelected(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || busy) return;

    const validationError = validateProfileAvatarFile(selectedFile);
    if (validationError) {
      setErrorMessage(validationError);
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setUploading(true);
    setUploadProgress(5);

    try {
      await onUploadFile(selectedFile, (pct) => {
        setUploadProgress(Math.max(5, pct));
      });
      setSelectedFile(null);
      setStatusMessage(
        language === 'bn'
          ? 'প্রোফাইল ছবি সফলভাবে আপলোড হয়েছে!'
          : 'Profile photo saved successfully!'
      );
      onClose();
    } catch (err: any) {
      setUploadProgress(0);
      setErrorMessage(
        err?.message ||
          (language === 'bn'
            ? 'ছবি আপলোড করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।'
            : 'Failed to upload profile photo. Please try again.')
      );
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    if (busy) return;

    // If user only staged a local preview and hasn't saved it yet, discard preview first if no server avatar exists
    if (selectedFile && !hasCurrentAvatar) {
      setSelectedFile(null);
      setErrorMessage(null);
      setStatusMessage(null);
      return;
    }

    if (!hasCurrentAvatar) return;

    setErrorMessage(null);
    setStatusMessage(null);
    setRemoving(true);

    try {
      await onRemovePhoto();
      setSelectedFile(null);
      setUploadProgress(0);
      setStatusMessage(
        language === 'bn'
          ? 'প্রোফাইল ছবি মুছে ফেলা হয়েছে।'
          : 'Profile photo removed.'
      );
      onClose();
    } catch (err: any) {
      setErrorMessage(
        err?.message ||
          (language === 'bn'
            ? 'ছবি মুছতে ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'
            : 'Failed to remove profile photo. Please try again.')
      );
    } finally {
      setRemoving(false);
    }
  };

  const triggerDevicePicker = () => {
    if (busy) return;
    fileInputRef.current?.click();
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title={language === 'en' ? 'Profile Photo' : 'প্রোফাইল ছবি'}
      subtitle={
        language === 'en'
          ? `Upload a photo from your device (JPG, JPEG, PNG, WEBP · Max ${PROFILE_AVATAR_MAX_MB} MB)`
          : `ডিভাইস থেকে ছবি আপলোড করুন (JPG, JPEG, PNG, WEBP · সর্বোচ্চ ${PROFILE_AVATAR_MAX_MB} MB)`
      }
      size="md"
    >
      <form id="profile-photo-upload-form" onSubmit={handleSubmit} className="space-y-5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={handleInputChange}
          className="hidden"
          aria-label={language === 'en' ? 'Select profile photo from device' : 'ডিভাইস থেকে প্রোফাইল ছবি নির্বাচন করুন'}
        />

        {/* Current / Preview Section */}
        <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
          <div className="relative shrink-0">
            <div className="w-24 h-24 rounded-2xl overflow-hidden bg-white border-2 border-white shadow-md ring-1 ring-slate-200 flex items-center justify-center">
              {activePreviewSrc ? (
                <SafeImage
                  src={activePreviewSrc}
                  alt={userName || 'Profile photo preview'}
                  className="w-full h-full object-cover"
                  fallback={
                    <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400">
                      <User size={34} />
                    </div>
                  }
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400">
                  <User size={34} />
                </div>
              )}
            </div>
            <span
              className={`absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shadow-xs border ${
                previewUrl
                  ? 'bg-[#2563EB] text-white border-[#2563EB]'
                  : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {previewUrl
                ? language === 'en'
                  ? 'Preview'
                  : 'প্রিভিউ'
                : hasCurrentAvatar
                  ? language === 'en'
                    ? 'Current'
                    : 'বর্তমান'
                  : language === 'en'
                    ? 'No Photo'
                    : 'ছবি নেই'}
            </span>
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
            <div>
              <p className="text-sm font-bold text-[#0F172A] truncate">
                {selectedFile
                  ? selectedFile.name
                  : hasCurrentAvatar
                    ? language === 'en'
                      ? 'Current Profile Photo'
                      : 'বর্তমান প্রোফাইল ছবি'
                    : language === 'en'
                      ? 'No profile photo uploaded yet'
                      : 'এখনো কোনো প্রোফাইল ছবি আপলোড করা হয়নি'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedFile
                  ? `${formatBytes(selectedFile.size)} · ${
                      language === 'en'
                        ? 'Ready to save. Click Upload Photo below.'
                        : 'সংরক্ষণের জন্য প্রস্তুত। নিচে আপলোড বাটনে ক্লিক করুন।'
                    }`
                  : language === 'en'
                    ? `Supports JPG, JPEG, PNG, WEBP up to ${PROFILE_AVATAR_MAX_MB} MB.`
                    : `JPG, JPEG, PNG, WEBP ফরম্যাটে সর্বোচ্চ ${PROFILE_AVATAR_MAX_MB} MB সমর্থিত।`}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={triggerDevicePicker}
                leftIcon={hasCurrentAvatar || selectedFile ? <RefreshCw size={14} /> : <Camera size={14} />}
              >
                {hasCurrentAvatar || selectedFile
                  ? language === 'en'
                    ? 'Change Photo'
                    : 'ছবি পরিবর্তন'
                  : language === 'en'
                    ? 'Choose Photo'
                    : 'ছবি নির্বাচন'}
              </Button>

              {(hasCurrentAvatar || selectedFile) && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  loading={removing}
                  disabled={uploading}
                  onClick={handleRemove}
                  leftIcon={<Trash2 size={14} />}
                >
                  {language === 'en' ? 'Remove Photo' : 'ছবি মুছুন'}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Device Dropzone */}
        <div
          role="button"
          tabIndex={busy ? -1 : 0}
          onClick={triggerDevicePicker}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !busy) {
              e.preventDefault();
              triggerDevicePicker();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-5 text-center transition-all cursor-pointer select-none ${
            isDragging
              ? 'border-[#2563EB] bg-blue-50/80'
              : 'border-slate-300 hover:border-[#2563EB]/60 hover:bg-slate-50/70 bg-white'
          } ${busy ? 'opacity-60 pointer-events-none' : ''}`}
        >
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-2.5 border border-blue-100">
            <ImagePlus size={20} />
          </div>
          <p className="text-xs sm:text-sm font-bold text-[#0F172A]">
            {language === 'en'
              ? 'Click to select or drag & drop an image here'
              : 'এখানে ক্লিক করে ছবি নির্বাচন করুন অথবা টেনে এনে ছাড়ুন'}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {language === 'en'
              ? `JPG, JPEG, PNG or WEBP · Max file size ${PROFILE_AVATAR_MAX_MB} MB`
              : `JPG, JPEG, PNG অথবা WEBP · সর্বোচ্চ ফাইল সাইজ ${PROFILE_AVATAR_MAX_MB} MB`}
          </p>
        </div>

        {/* Upload Progress Bar */}
        {uploading && (
          <div className="space-y-1.5" aria-live="polite">
            <div className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
              <span>{language === 'en' ? 'Uploading photo...' : 'ছবি আপলোড হচ্ছে...'}</span>
              <span className="tabular-nums text-[#2563EB]">{uploadProgress}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-[#2563EB] rounded-full transition-all duration-150"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Validation / Upload Feedback */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium"
          >
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {statusMessage && !errorMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium"
          >
            <CheckCircle2 size={16} className="shrink-0 mt-0.5" />
            <span>{statusMessage}</span>
          </div>
        )}

        {/* Footer Buttons */}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => {
              if (selectedFile) {
                setSelectedFile(null);
                setErrorMessage(null);
              } else {
                onClose();
              }
            }}
            className="w-full sm:w-auto"
          >
            {selectedFile
              ? language === 'en'
                ? 'Discard Preview'
                : 'প্রিভিউ বাতিল'
              : language === 'en'
                ? 'Cancel'
                : 'বাতিল'}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            loading={uploading}
            loadingText={language === 'en' ? 'Uploading...' : 'আপলোড হচ্ছে...'}
            disabled={!selectedFile || busy}
            leftIcon={<Upload size={15} />}
            className="w-full sm:w-auto"
          >
            {language === 'en' ? 'Upload Photo' : 'ছবি আপলোড করুন'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
