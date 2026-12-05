import { apiFetch, uploadFormDataWithProgress } from './apiClient';

export type UploadFolder = 'products' | 'brands' | 'banners' | 'categories' | 'logo' | 'avatar' | 'general';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXT_REGEX = /\.(jpe?g|png|webp)$/i;
const ENV_MAX_MB = Number((import.meta as any)?.env?.VITE_UPLOAD_MAX_FILE_SIZE_MB || 5);
const MAX_SIZE_MB = Number.isFinite(ENV_MAX_MB) && ENV_MAX_MB > 0 ? ENV_MAX_MB : 5;
const MAX_SIZE_BYTES = Math.round(MAX_SIZE_MB * 1024 * 1024);

export const PROFILE_AVATAR_MAX_MB = 2;
export const PROFILE_AVATAR_MAX_BYTES = PROFILE_AVATAR_MAX_MB * 1024 * 1024;

export interface UploadedImageResult {
  url: string;
  public_id: string;
}

export function validateImageFile(file: File, maxBytes = MAX_SIZE_BYTES, maxMb = MAX_SIZE_MB): string | null {
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  if (!ALLOWED_TYPES.has(mime) || !ALLOWED_EXT_REGEX.test(name)) {
    return 'Only JPG, JPEG, PNG, and WEBP images are allowed.';
  }
  if (file.size <= 0) {
    return 'Selected image file is empty.';
  }
  if (file.size > maxBytes) {
    return `Image file must be ${maxMb} MB or smaller.`;
  }
  return null;
}

export function validateProfileAvatarFile(file: File): string | null {
  return validateImageFile(file, PROFILE_AVATAR_MAX_BYTES, PROFILE_AVATAR_MAX_MB);
}

export async function uploadImageFile(file: File, folder: UploadFolder = 'general'): Promise<UploadedImageResult> {
  const validationError =
    folder === 'avatar' ? validateProfileAvatarFile(file) : validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const formData = new FormData();
  formData.append('folder', folder);
  formData.append('file', file);

  const res = await apiFetch<any>('/api/uploads', {
    method: 'POST',
    body: formData,
  });

  const url = String(res?.data?.url || res?.url || '').trim();
  const publicId = String(res?.data?.public_id || res?.public_id || '').trim();

  if (!url) {
    throw new Error('Upload succeeded but no URL was returned.');
  }
  if (url.length > 512) {
    throw new Error('Returned image URL exceeds 512 character limit.');
  }

  return { url, public_id: publicId };
}

export async function uploadProfileAvatarFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<any> {
  const validationError = validateProfileAvatarFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const formData = new FormData();
  formData.append('file', file);

  return uploadFormDataWithProgress('/api/auth/profile/avatar', formData, onProgress);
}

export async function removeProfileAvatarRequest(): Promise<any> {
  return apiFetch('/api/auth/profile/avatar', {
    method: 'DELETE',
  });
}
