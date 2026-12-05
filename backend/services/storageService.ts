import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.ts';

export type StorageProviderName = 'cloudinary' | 'local';

export interface UploadImageParams {
  buffer: Buffer;
  folder: string;
  extension: 'jpg' | 'png' | 'webp';
  mimeType: string;
}

export interface StoredImageResult {
  url: string;
  public_id: string;
  provider: StorageProviderName;
}

export interface ImageStorageProvider {
  readonly name: StorageProviderName;
  uploadImage(params: UploadImageParams): Promise<StoredImageResult>;
  deleteImage(publicId: string): Promise<void>;
}

export interface ResolvedManagedImage {
  canonicalKey: string;
  provider: StorageProviderName;
  publicId: string;
  folder: string;
  relativePath?: string;
  canonicalUrl?: string;
}

export interface StorageDeleteOutcome {
  status: 'deleted' | 'missing' | 'skipped' | 'error';
  error?: string;
}

const SAFE_FOLDER_REGEX = /^[a-z0-9_-]{1,40}$/;
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._-]+$/;
const SAFE_CLOUDINARY_PUBLIC_ID_REGEX = /^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9._-]+)*$/;

export const ALLOWED_PUBLIC_UPLOAD_FOLDERS = new Set([
  'avatar',
  'product',
  'products',
  'banner',
  'banners',
  'brand',
  'brands',
  'category',
  'categories',
  'logo',
  'general',
]);

export const PRIVATE_UPLOAD_FOLDERS = new Set([
  'payment-proofs',
  'payment_proofs',
  'proofs',
  'private',
  'payment-documents',
  'payment_documents',
]);

export function isPrivateUploadPath(requestPath: string): boolean {
  let decoded = String(requestPath || '');
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    // Malformed percent encoding should still be inspected raw
  }

  const normalized = path.posix
    .normalize(decoded.replace(/\\/g, '/'))
    .replace(/^\/+/, '')
    .toLowerCase();

  if (!normalized || normalized === '.') return false;

  const segments = normalized.split('/').filter(Boolean);
  const effectiveSegments = segments[0] === 'uploads' ? segments.slice(1) : segments;
  if (effectiveSegments.length === 0) return false;

  return effectiveSegments.some((segment) => PRIVATE_UPLOAD_FOLDERS.has(segment));
}

export function getUploadsRootDir(): string {
  return path.resolve(process.cwd(), 'uploads');
}

function sanitizeFolderName(folder: string): string {
  const cleaned = String(folder || 'general')
    .trim()
    .toLowerCase();
  if (!SAFE_FOLDER_REGEX.test(cleaned)) {
    return 'general';
  }
  return cleaned;
}

function assertPublicUploadFolderAllowed(folder: string): string {
  const safeFolder = sanitizeFolderName(folder);
  if (PRIVATE_UPLOAD_FOLDERS.has(safeFolder)) {
    throw new Error('Private payment proof documents cannot be stored in public upload directories.');
  }
  return safeFolder;
}

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME &&
      env.CLOUDINARY_API_KEY &&
      env.CLOUDINARY_API_SECRET
  );
}

let cloudinaryDestroyHookForTests:
  | ((publicId: string) => Promise<StorageDeleteOutcome>)
  | null = null;

export function setCloudinaryDestroyHookForTests(
  hook: ((publicId: string) => Promise<StorageDeleteOutcome>) | null
): void {
  cloudinaryDestroyHookForTests = hook;
}

class CloudinaryStorageProvider implements ImageStorageProvider {
  readonly name: StorageProviderName = 'cloudinary';

  private configure() {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  }

  async uploadImage(params: UploadImageParams): Promise<StoredImageResult> {
    this.configure();
    const safeFolder = assertPublicUploadFolderAllowed(params.folder);

    const result = await new Promise<{ secure_url: string; public_id: string }>((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: `alpha_tech/${safeFolder}`,
          resource_type: 'image',
        },
        (error, uploadResult) => {
          if (error || !uploadResult) {
            return reject(error || new Error('Cloudinary upload failed.'));
          }
          resolve({
            secure_url: uploadResult.secure_url,
            public_id: uploadResult.public_id,
          });
        }
      );
      stream.end(params.buffer);
    });

    return {
      url: result.secure_url,
      public_id: result.public_id,
      provider: 'cloudinary',
    };
  }

  async destroyAsset(publicId: string): Promise<StorageDeleteOutcome> {
    if (!publicId || publicId.startsWith('local:')) {
      return { status: 'skipped' };
    }
    if (cloudinaryDestroyHookForTests) {
      return cloudinaryDestroyHookForTests(publicId);
    }
    if (!isCloudinaryConfigured()) {
      return { status: 'skipped' };
    }
    this.configure();
    try {
      const res = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
      if (res && typeof res === 'object') {
        const resultVal = String(res.result || '').toLowerCase();
        if (resultVal === 'not found' || resultVal === 'not_found') {
          return { status: 'missing' };
        }
        if (resultVal === 'ok' || resultVal === 'success' || resultVal === 'deleted') {
          return { status: 'deleted' };
        }
      }
      return { status: 'error', error: `Unexpected Cloudinary destroy response: ${JSON.stringify(res)}` };
    } catch (err: any) {
      const msg = err?.message || String(err);
      console.warn('[StorageService] Cloudinary destroy failed:', msg);
      return { status: 'error', error: msg };
    }
  }

  async deleteImage(publicId: string): Promise<void> {
    await this.destroyAsset(publicId);
  }
}

class LocalDiskStorageProvider implements ImageStorageProvider {
  readonly name: StorageProviderName = 'local';

  async uploadImage(params: UploadImageParams): Promise<StoredImageResult> {
    const uploadsRoot = getUploadsRootDir();
    const safeFolder = assertPublicUploadFolderAllowed(params.folder);

    try {
      const rootStat = await fs.lstat(uploadsRoot);
      if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
        throw new Error('Uploads root is a symlink or not a directory.');
      }
    } catch (err: any) {
      if (err?.code !== 'ENOENT') {
        throw err;
      }
    }

    const folderDir = path.resolve(uploadsRoot, safeFolder);
    if (!folderDir.startsWith(uploadsRoot + path.sep)) {
      throw new Error('Invalid storage target directory.');
    }

    await fs.mkdir(folderDir, { recursive: true });

    const folderStat = await fs.lstat(folderDir);
    if (folderStat.isSymbolicLink() || !folderStat.isDirectory()) {
      throw new Error('Target upload folder is a symlink or not a directory.');
    }

    const realRoot = await fs.realpath(uploadsRoot);
    const realFolder = await fs.realpath(folderDir);
    if (!realFolder.startsWith(realRoot + path.sep)) {
      throw new Error('Target upload folder escapes uploads root.');
    }

    const filename = `${crypto.randomUUID()}.${params.extension}`;
    const targetPath = path.resolve(folderDir, filename);

    if (!targetPath.startsWith(folderDir + path.sep)) {
      throw new Error('Invalid storage target file path.');
    }

    await fs.writeFile(targetPath, params.buffer);

    const realTarget = await fs.realpath(targetPath);
    if (!realTarget.startsWith(realFolder + path.sep)) {
      await fs.unlink(targetPath).catch(() => {});
      throw new Error('Written file path escapes upload folder.');
    }

    return {
      url: `/uploads/${safeFolder}/${filename}`,
      public_id: `local:${safeFolder}/${filename}`,
      provider: 'local',
    };
  }

  async deleteLocalFile(relativePath: string): Promise<StorageDeleteOutcome> {
    if (
      !relativePath ||
      relativePath.includes('..') ||
      relativePath.includes('\0') ||
      relativePath.includes('\\') ||
      path.isAbsolute(relativePath)
    ) {
      return { status: 'skipped', error: 'Unsafe local relative path.' };
    }

    const parts = relativePath.split('/').filter(Boolean);
    if (parts.length !== 2) {
      return { status: 'skipped', error: 'Unexpected local relative path structure.' };
    }

    const [folder, filename] = parts;
    if (
      !ALLOWED_PUBLIC_UPLOAD_FOLDERS.has(folder.toLowerCase()) ||
      PRIVATE_UPLOAD_FOLDERS.has(folder.toLowerCase()) ||
      !SAFE_FILENAME_REGEX.test(filename)
    ) {
      return { status: 'skipped', error: 'Disallowed local upload folder or filename.' };
    }

    const uploadsRoot = getUploadsRootDir();
    const targetPath = path.resolve(uploadsRoot, folder, filename);
    if (!targetPath.startsWith(uploadsRoot + path.sep)) {
      return { status: 'skipped', error: 'Resolved path escapes uploads root.' };
    }

    try {
      const stat = await fs.lstat(targetPath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        return { status: 'skipped', error: 'Refusing to delete non-regular file or symlink.' };
      }

      const realRoot = await fs.realpath(uploadsRoot);
      const realTarget = await fs.realpath(targetPath);
      if (!realTarget.startsWith(realRoot + path.sep)) {
        return { status: 'skipped', error: 'Realpath escapes uploads root.' };
      }

      await fs.unlink(realTarget);
      return { status: 'deleted' };
    } catch (err: any) {
      if (err?.code === 'ENOENT') {
        return { status: 'missing' };
      }
      const msg = err?.message || String(err);
      console.warn('[StorageService] Local unlink failed:', msg);
      return { status: 'error', error: msg };
    }
  }

  async deleteImage(publicId: string): Promise<void> {
    if (!publicId || !publicId.startsWith('local:')) return;
    await this.deleteLocalFile(publicId.slice('local:'.length));
  }
}

const cloudinaryProvider = new CloudinaryStorageProvider();
const localProvider = new LocalDiskStorageProvider();

export function getImageStorageProvider(): ImageStorageProvider {
  return isCloudinaryConfigured() ? cloudinaryProvider : localProvider;
}

export async function deleteLocalUploadFile(relativePath: string): Promise<StorageDeleteOutcome> {
  return localProvider.deleteLocalFile(relativePath);
}

export async function destroyCloudinaryAsset(publicId: string): Promise<StorageDeleteOutcome> {
  return cloudinaryProvider.destroyAsset(publicId);
}

export const AVATAR_MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;

function hasUnsafePathTokens(value: string): boolean {
  if (!value || value.includes('\0') || value.includes('..') || value.includes('\\')) {
    return true;
  }
  const lower = value.toLowerCase();
  if (lower.includes('%2e') || lower.includes('%5c') || lower.includes('%00')) {
    return true;
  }
  return false;
}

function isTrustedLocalUploadOrigin(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (isLocalHost && env.NODE_ENV !== 'production') {
    return true;
  }
  if (env.APP_URL) {
    try {
      const appUrl = new URL(env.APP_URL);
      if (parsed.origin === appUrl.origin) return true;
    } catch {
      // Ignore malformed/placeholder APP_URL
    }
  }
  if (env.CORS_ORIGIN) {
    for (const rawOrigin of env.CORS_ORIGIN.split(',')) {
      const trimmed = rawOrigin.trim();
      if (!trimmed || trimmed === '*') continue;
      try {
        const allowedUrl = new URL(trimmed);
        if (parsed.origin === allowedUrl.origin) return true;
      } catch {
        // Ignore non-URL CORS entries
      }
    }
  }
  return false;
}

export function extractManagedLocalUpload(input?: string | null): ResolvedManagedImage | null {
  const raw = String(input || '').trim();
  if (!raw || hasUnsafePathTokens(raw)) return null;

  let folder = '';
  let filename = '';

  if (raw.startsWith('local:')) {
    const rest = raw.slice('local:'.length).trim();
    const parts = rest.split('/').filter(Boolean);
    if (parts.length !== 2) return null;
    [folder, filename] = parts;
  } else {
    let pathname = raw;
    if (/^https?:\/\//i.test(raw)) {
      try {
        const parsed = new URL(raw);
        if (!isTrustedLocalUploadOrigin(parsed)) {
          return null;
        }
        pathname = parsed.pathname;
      } catch {
        return null;
      }
    } else if (!raw.startsWith('/')) {
      return null;
    }

    const cleanPath = pathname.split(/[?#]/)[0];
    if (!cleanPath.startsWith('/uploads/')) {
      return null;
    }

    let decodedPath = cleanPath;
    try {
      decodedPath = decodeURIComponent(cleanPath);
    } catch {
      return null;
    }

    if (hasUnsafePathTokens(decodedPath) || isPrivateUploadPath(decodedPath)) {
      return null;
    }

    const segments = decodedPath.slice('/uploads/'.length).split('/').filter(Boolean);
    if (segments.length !== 2) {
      return null;
    }
    [folder, filename] = segments;
  }

  const normalizedFolder = folder.toLowerCase();
  if (
    !ALLOWED_PUBLIC_UPLOAD_FOLDERS.has(normalizedFolder) ||
    PRIVATE_UPLOAD_FOLDERS.has(normalizedFolder) ||
    !SAFE_FILENAME_REGEX.test(filename) ||
    filename === '.' ||
    filename === '..'
  ) {
    return null;
  }

  const relativePath = `${normalizedFolder}/${filename}`;
  const canonicalUrl = `/uploads/${relativePath}`;
  const publicId = `local:${relativePath}`;

  // Double-check filesystem root confinement symbolically
  const uploadsRoot = getUploadsRootDir();
  const targetPath = path.resolve(uploadsRoot, relativePath);
  if (!targetPath.startsWith(uploadsRoot + path.sep)) {
    return null;
  }

  return {
    canonicalKey: publicId,
    provider: 'local',
    publicId,
    folder: normalizedFolder,
    relativePath,
    canonicalUrl,
  };
}

export function extractManagedCloudinaryAsset(input?: string | null): ResolvedManagedImage | null {
  const raw = String(input || '').trim();
  if (!raw || hasUnsafePathTokens(raw)) return null;
  if (raw.startsWith('local:') || raw.startsWith('/')) return null;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      if (parsed.hostname !== 'res.cloudinary.com') return null;
      if (env.CLOUDINARY_CLOUD_NAME) {
        const pathSegments = parsed.pathname.split('/').filter(Boolean);
        if (pathSegments[0] !== env.CLOUDINARY_CLOUD_NAME) {
          return null;
        }
      }
      const marker = '/image/upload/';
      const markerIdx = parsed.pathname.indexOf(marker);
      if (markerIdx === -1) return null;

      let remainder = parsed.pathname.slice(markerIdx + marker.length).replace(/^\/+/, '');
      const alphaIdx = remainder.indexOf('alpha_tech/');
      if (alphaIdx === -1) return null;
      remainder = remainder.slice(alphaIdx);
      const withoutExt = remainder.replace(/\.[a-zA-Z0-9]+$/, '');
      const parts = withoutExt.split('/').filter(Boolean);
      if (parts.length < 3 || parts[0] !== 'alpha_tech') return null;

      const folder = parts[1].toLowerCase();
      if (PRIVATE_UPLOAD_FOLDERS.has(folder) || !ALLOWED_PUBLIC_UPLOAD_FOLDERS.has(folder)) {
        return null;
      }

      return {
        canonicalKey: `cloudinary:${withoutExt}`,
        provider: 'cloudinary',
        publicId: withoutExt,
        folder,
      };
    } catch {
      return null;
    }
  }

  // Raw Cloudinary public_id (must start with alpha_tech/ and match allowed public folder policy)
  if (!SAFE_CLOUDINARY_PUBLIC_ID_REGEX.test(raw)) {
    return null;
  }

  const parts = raw.split('/').filter(Boolean);
  if (parts.length < 3 || parts[0] !== 'alpha_tech') {
    return null;
  }
  const folder = parts[1].toLowerCase();
  if (PRIVATE_UPLOAD_FOLDERS.has(folder) || !ALLOWED_PUBLIC_UPLOAD_FOLDERS.has(folder)) {
    return null;
  }

  return {
    canonicalKey: `cloudinary:${raw}`,
    provider: 'cloudinary',
    publicId: raw,
    folder,
  };
}

export function resolveManagedImage(input: {
  url?: string | null;
  publicId?: string | null;
}): ResolvedManagedImage | null {
  if (input.url) {
    const localFromUrl = extractManagedLocalUpload(input.url);
    if (localFromUrl) return localFromUrl;

    const cloudinaryFromUrl = extractManagedCloudinaryAsset(input.url);
    if (cloudinaryFromUrl) return cloudinaryFromUrl;
  }

  if (input.publicId) {
    const localFromId = extractManagedLocalUpload(input.publicId);
    if (localFromId) return localFromId;

    const cloudinaryFromId = extractManagedCloudinaryAsset(input.publicId);
    if (cloudinaryFromId) return cloudinaryFromId;
  }

  return null;
}

/**
 * Reconciles explicit `cloudinary_public_id` / `primary_cloudinary_id` metadata without
 * automatically backfilling `local:` IDs when callers omit them, while clearing stale IDs
 * when an image URL is cleared or replaced with a mismatched URL.
 */
export function reconcilePublicIdMetadata(params: {
  nextUrl?: string | null;
  incomingPublicId?: string | null;
  existingUrl?: string | null;
  existingPublicId?: string | null;
}): string | null {
  if (params.nextUrl === null) {
    return null;
  }

  const effectiveUrl =
    params.nextUrl !== undefined ? params.nextUrl : (params.existingUrl ?? null);

  if (!effectiveUrl) {
    return null;
  }

  if (params.incomingPublicId === null) {
    return null;
  }

  if (typeof params.incomingPublicId === 'string') {
    const cleanIncomingId = params.incomingPublicId.trim();
    if (!cleanIncomingId) return null;

    const idAsset = resolveManagedImage({ publicId: cleanIncomingId });
    const urlAsset = resolveManagedImage({ url: effectiveUrl });

    if (idAsset && urlAsset) {
      return idAsset.canonicalKey === urlAsset.canonicalKey ? cleanIncomingId : null;
    }

    if (idAsset && idAsset.provider === 'local' && !urlAsset) {
      // External or static URL must not keep a stale local:... identifier
      return null;
    }

    if (idAsset && idAsset.provider === 'cloudinary') {
      if (effectiveUrl.includes(cleanIncomingId)) {
        return cleanIncomingId;
      }
      return null;
    }

    return null;
  }

  // incomingPublicId was undefined
  if (params.nextUrl !== undefined && params.nextUrl !== params.existingUrl) {
    return null;
  }

  return params.existingPublicId ?? null;
}

export function extractManagedAvatarPublicId(avatarUrl?: string | null): string | null {
  const local = extractManagedLocalUpload(avatarUrl);
  if (local && local.folder === 'avatar') {
    return local.publicId;
  }
  const cloud = extractManagedCloudinaryAsset(avatarUrl);
  if (cloud && cloud.folder === 'avatar') {
    return cloud.publicId;
  }
  return null;
}

/**
 * Low-level provider delete helper retained ONLY for test teardown cleanup.
 * Production code must use imageLifecycleService.deleteImagesIfUnreferenced().
 */
export async function deleteStoredImage(publicId?: string | null): Promise<void> {
  if (!publicId) return;
  if (publicId.startsWith('local:')) {
    await localProvider.deleteImage(publicId);
    return;
  }
  await cloudinaryProvider.deleteImage(publicId);
}

