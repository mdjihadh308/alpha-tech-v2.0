import fs from 'node:fs/promises';
import path from 'node:path';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { getDbPool, isDbConnectionError, testDbConnection } from '../config/db.ts';
import { isMockDataEnabled } from '../config/env.ts';
import { mockRepo } from './mockRepository.ts';
import {
  ALLOWED_PUBLIC_UPLOAD_FOLDERS,
  PRIVATE_UPLOAD_FOLDERS,
  ResolvedManagedImage,
  deleteLocalUploadFile,
  destroyCloudinaryAsset,
  getUploadsRootDir,
  resolveManagedImage,
} from './storageService.ts';

export type ImageCandidateInput =
  | string
  | null
  | undefined
  | {
      url?: string | null;
      publicId?: string | null;
    };

export interface DeleteImageOutcome {
  key: string;
  provider: 'local' | 'cloudinary';
  action:
    | 'deleted'
    | 'missing'
    | 'skipped_referenced'
    | 'skipped_lock_failed'
    | 'skipped_error';
  refs?: number;
  error?: string;
}

export interface OrphanScanFileReport {
  path: string;
  folder: string;
  sizeBytes: number;
  mtimeIso: string;
  ageHours: number;
  status: 'referenced' | 'protected_recent' | 'orphan_dry_run_only';
}

export interface OrphanScanReport {
  mode: 'dry_run';
  scannedAt: string;
  minAgeHours: number;
  summary: {
    totalFilesScanned: number;
    referencedCount: number;
    protectedRecentCount: number;
    orphanDryRunCount: number;
    totalOrphanBytes: number;
    excludedFolders: string[];
  };
  files: OrphanScanFileReport[];
}

export class ImageLockAcquisitionError extends Error {
  readonly code = 'IMAGE_LOCK_TIMEOUT';
  readonly status = 409;

  constructor(message = 'Image asset is currently busy with another operation. Please retry.') {
    super(message);
    this.name = 'ImageLockAcquisitionError';
  }
}

export class OrphanScanUnavailableError extends Error {
  readonly code = 'ORPHAN_SCAN_UNAVAILABLE';
  readonly status = 503;

  constructor(message = 'Database reference verification is unavailable; dry-run scan aborted fail-closed.') {
    super(message);
    this.name = 'OrphanScanUnavailableError';
  }
}

export interface ImageLifecycleTestHooks {
  onBeforeRefCheck?: (canonicalKey: string) => Promise<void> | void;
  onAfterRefCheckBeforeDelete?: (canonicalKey: string, refs: number) => Promise<void> | void;
  onAfterMutationInsideLock?: (canonicalKeys: string[]) => Promise<void> | void;
}

let testHooks: ImageLifecycleTestHooks | null = null;

export function setImageLifecycleHooksForTests(hooks: ImageLifecycleTestHooks | null): void {
  testHooks = hooks;
}

// =============================================================
// Canonical Normalization Helpers
// =============================================================

export function resolveCandidateAssets(inputs: ImageCandidateInput[]): ResolvedManagedImage[] {
  const byKey = new Map<string, ResolvedManagedImage>();

  for (const item of inputs) {
    if (!item) continue;
    if (typeof item === 'string') {
      const resolved = resolveManagedImage({ url: item, publicId: item });
      if (resolved) {
        byKey.set(resolved.canonicalKey, resolved);
      }
      continue;
    }

    if (item.url) {
      const fromUrl = resolveManagedImage({ url: item.url });
      if (fromUrl) {
        byKey.set(fromUrl.canonicalKey, fromUrl);
      }
    }
    if (item.publicId) {
      const fromId = resolveManagedImage({ publicId: item.publicId });
      if (fromId) {
        byKey.set(fromId.canonicalKey, fromId);
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.canonicalKey.localeCompare(b.canonicalKey)
  );
}

export function extractAllowlistedSettingImageUrls(
  settingKey: string,
  rawConfig: unknown
): { urls: string[]; uncertain: boolean } {
  if (rawConfig === null || rawConfig === undefined) {
    return { urls: [], uncertain: false };
  }

  let config: any = rawConfig;
  if (typeof rawConfig === 'string') {
    const trimmed = rawConfig.trim();
    if (!trimmed) return { urls: [], uncertain: false };
    try {
      config = JSON.parse(trimmed);
    } catch {
      return { urls: [], uncertain: true };
    }
  }

  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    return { urls: [], uncertain: true };
  }

  const urls: string[] = [];
  const pushIfString = (val: unknown) => {
    if (typeof val === 'string' && val.trim()) {
      urls.push(val.trim());
    }
  };

  if (settingKey === 'logo_settings') {
    pushIfString(config.logo_url);
    pushIfString(config.mobile_logo_url);
    pushIfString(config.favicon_url);
    return { urls, uncertain: false };
  }

  if (settingKey === 'global') {
    if (config.openingNotice && typeof config.openingNotice === 'object') {
      pushIfString(config.openingNotice.image);
    }
    if (Array.isArray(config.repairServices)) {
      for (const item of config.repairServices) {
        if (item && typeof item === 'object') pushIfString(item.image);
      }
    }
    if (Array.isArray(config.repair_services)) {
      for (const item of config.repair_services) {
        if (item && typeof item === 'object') pushIfString(item.image);
      }
    }
    return { urls, uncertain: false };
  }

  if (settingKey === 'repair_services') {
    for (const arrKey of ['items', 'services', 'repairServices']) {
      if (Array.isArray(config[arrKey])) {
        for (const item of config[arrKey]) {
          if (item && typeof item === 'object') pushIfString(item.image);
        }
      }
    }
    return { urls, uncertain: false };
  }

  return { urls, uncertain: false };
}

export function collectManagedAssetsFromSettingConfig(
  settingKey: string,
  config: unknown
): ResolvedManagedImage[] {
  const { urls } = extractAllowlistedSettingImageUrls(settingKey, config);
  return resolveCandidateAssets(urls);
}

// =============================================================
// Layer 1: In-Process Keyed Async Mutex (Deadlock-Free Sorted)
// =============================================================

const activeMutexChains = new Map<string, Promise<void>>();

async function acquireSingleInProcessLock(key: string): Promise<() => void> {
  const prev = activeMutexChains.get(key) ?? Promise.resolve();
  let releaseFn!: () => void;
  const next = new Promise<void>((resolve) => {
    releaseFn = resolve;
  });
  const tail = prev.then(
    () => next,
    () => next
  );
  activeMutexChains.set(key, tail);

  await prev;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    releaseFn();
    if (activeMutexChains.get(key) === tail) {
      activeMutexChains.delete(key);
    }
  };
}

export async function withInProcessImageLocks<T>(
  rawKeys: string[],
  fn: () => Promise<T>
): Promise<T> {
  const sortedKeys = Array.from(new Set(rawKeys.filter(Boolean))).sort();
  const releasers: Array<() => void> = [];
  try {
    for (const key of sortedKeys) {
      releasers.push(await acquireSingleInProcessLock(key));
    }
    return await fn();
  } finally {
    while (releasers.length > 0) {
      releasers.pop()?.();
    }
  }
}

// =============================================================
// Layer 2: Dedicated PoolConnection + MySQL Session Advisory Lock
// =============================================================

const DEFAULT_ADVISORY_LOCK_TIMEOUT_SEC = 5;

async function withDbConnectionAndImageLocks<T>(
  rawKeys: string[],
  fn: (conn: PoolConnection) => Promise<T>,
  timeoutSec = DEFAULT_ADVISORY_LOCK_TIMEOUT_SEC
): Promise<T> {
  const sortedKeys = Array.from(new Set(rawKeys.filter(Boolean))).sort();

  return withInProcessImageLocks(sortedKeys, async () => {
    const pool = getDbPool();
    const conn = await pool.getConnection();
    const acquiredKeys: string[] = [];
    let connectionBroken = false;

    try {
      for (const key of sortedKeys) {
        const [rows] = await conn.query<RowDataPacket[]>(
          `SELECT GET_LOCK(SHA2(CONCAT('alphatech:img:', ?), 256), ?) AS acquired`,
          [key, timeoutSec]
        );
        const acquired = Number(rows?.[0]?.acquired);
        if (acquired !== 1) {
          throw new ImageLockAcquisitionError(
            `Could not acquire image advisory lock for "${key}" within ${timeoutSec}s.`
          );
        }
        acquiredKeys.push(key);
      }

      return await fn(conn);
    } catch (error) {
      if (isDbConnectionError(error)) {
        connectionBroken = true;
      }
      throw error;
    } finally {
      for (let i = acquiredKeys.length - 1; i >= 0; i--) {
        const key = acquiredKeys[i];
        try {
          await conn.query<RowDataPacket[]>(
            `SELECT RELEASE_LOCK(SHA2(CONCAT('alphatech:img:', ?), 256)) AS released`,
            [key]
          );
        } catch {
          connectionBroken = true;
        }
      }

      if (connectionBroken && typeof (conn as any).destroy === 'function') {
        try {
          (conn as any).destroy();
        } catch {
          // Ignore destroy failure
        }
      } else {
        conn.release();
      }
    }
  });
}

/**
 * Wraps any DB mutation that creates or retains image references inside the
 * two-layer image lock + single-connection MySQL transaction.
 */
export async function withLockedImageMutation<T>(
  incomingCandidates: ImageCandidateInput[],
  fn: (conn: PoolConnection) => Promise<T>
): Promise<T> {
  const assets = resolveCandidateAssets(incomingCandidates);
  const canonicalKeys = assets.map((a) => a.canonicalKey);

  return withDbConnectionAndImageLocks(canonicalKeys, async (conn) => {
    await conn.beginTransaction();
    try {
      const result = await fn(conn);
      await conn.commit();
      if (testHooks?.onAfterMutationInsideLock) {
        await testHooks.onAfterMutationInsideLock(canonicalKeys);
      }
      return result;
    } catch (error) {
      try {
        await conn.rollback();
      } catch {
        // Preserve original failure
      }
      throw error;
    }
  });
}

// =============================================================
// Reference Verification Queries (All Tables + Known Settings)
// =============================================================

function escapeLikePattern(token: string): string {
  return token.replace(/!/g, '!!').replace(/%/g, '!%').replace(/_/g, '!_');
}

function buildSearchPattern(asset: ResolvedManagedImage): string {
  if (asset.provider === 'local' && asset.relativePath) {
    return `%${escapeLikePattern(asset.relativePath)}%`;
  }
  return `%${escapeLikePattern(asset.publicId)}%`;
}

function rowMatchesTarget(
  targetKey: string,
  refUrl?: unknown,
  refId?: unknown
): boolean {
  if (typeof refUrl === 'string' && refUrl.trim()) {
    const resolved = resolveManagedImage({ url: refUrl });
    if (resolved?.canonicalKey === targetKey) return true;
  }
  if (typeof refId === 'string' && refId.trim()) {
    const resolved = resolveManagedImage({ publicId: refId });
    if (resolved?.canonicalKey === targetKey) return true;
  }
  return false;
}

const INSPECTED_SETTING_KEYS = ['logo_settings', 'global', 'repair_services'] as const;

export async function countImageReferencesOnConnection(
  conn: PoolConnection,
  asset: ResolvedManagedImage
): Promise<number> {
  const pattern = buildSearchPattern(asset);
  const targetKey = asset.canonicalKey;
  let totalRefs = 0;

  const [userRows] = await conn.query<RowDataPacket[]>(
    `SELECT avatar_url AS ref_val FROM users WHERE avatar_url LIKE ? ESCAPE '!'`,
    [pattern]
  );
  for (const r of userRows) {
    if (rowMatchesTarget(targetKey, r.ref_val)) totalRefs++;
  }

  const [productRows] = await conn.query<RowDataPacket[]>(
    `SELECT primary_image_url AS ref_url, primary_cloudinary_id AS ref_id FROM products WHERE primary_image_url LIKE ? ESCAPE '!' OR primary_cloudinary_id LIKE ? ESCAPE '!'`,
    [pattern, pattern]
  );
  for (const r of productRows) {
    if (rowMatchesTarget(targetKey, r.ref_url, r.ref_id)) totalRefs++;
  }

  const [galleryRows] = await conn.query<RowDataPacket[]>(
    `SELECT image_url AS ref_url, cloudinary_public_id AS ref_id FROM product_images WHERE image_url LIKE ? ESCAPE '!' OR cloudinary_public_id LIKE ? ESCAPE '!'`,
    [pattern, pattern]
  );
  for (const r of galleryRows) {
    if (rowMatchesTarget(targetKey, r.ref_url, r.ref_id)) totalRefs++;
  }

  const [categoryRows] = await conn.query<RowDataPacket[]>(
    `SELECT image_url AS ref_url, cloudinary_public_id AS ref_id FROM categories WHERE image_url LIKE ? ESCAPE '!' OR cloudinary_public_id LIKE ? ESCAPE '!'`,
    [pattern, pattern]
  );
  for (const r of categoryRows) {
    if (rowMatchesTarget(targetKey, r.ref_url, r.ref_id)) totalRefs++;
  }

  const [brandRows] = await conn.query<RowDataPacket[]>(
    `SELECT logo_url AS ref_url, cloudinary_public_id AS ref_id FROM brands WHERE logo_url LIKE ? ESCAPE '!' OR cloudinary_public_id LIKE ? ESCAPE '!'`,
    [pattern, pattern]
  );
  for (const r of brandRows) {
    if (rowMatchesTarget(targetKey, r.ref_url, r.ref_id)) totalRefs++;
  }

  const [bannerRows] = await conn.query<RowDataPacket[]>(
    `SELECT image_url AS ref_url, cloudinary_public_id AS ref_id FROM banners WHERE image_url LIKE ? ESCAPE '!' OR cloudinary_public_id LIKE ? ESCAPE '!'`,
    [pattern, pattern]
  );
  for (const r of bannerRows) {
    if (rowMatchesTarget(targetKey, r.ref_url, r.ref_id)) totalRefs++;
  }

  const [testimonialRows] = await conn.query<RowDataPacket[]>(
    `SELECT avatar_url AS ref_url, cloudinary_public_id AS ref_id FROM testimonials WHERE avatar_url LIKE ? ESCAPE '!' OR cloudinary_public_id LIKE ? ESCAPE '!'`,
    [pattern, pattern]
  );
  for (const r of testimonialRows) {
    if (rowMatchesTarget(targetKey, r.ref_url, r.ref_id)) totalRefs++;
  }

  const [orderItemRows] = await conn.query<RowDataPacket[]>(
    `SELECT product_image AS ref_val FROM order_items WHERE product_image LIKE ? ESCAPE '!'`,
    [pattern]
  );
  for (const r of orderItemRows) {
    if (rowMatchesTarget(targetKey, r.ref_val)) totalRefs++;
  }

  const [settingRows] = await conn.query<RowDataPacket[]>(
    `SELECT setting_key, config_json FROM site_settings WHERE setting_key IN ('logo_settings', 'global', 'repair_services')`,
    []
  );
  for (const r of settingRows) {
    const key = String(r.setting_key || '');
    const extracted = extractAllowlistedSettingImageUrls(key, r.config_json);
    if (extracted.uncertain) {
      throw new Error(`Malformed or unparseable site_settings JSON for "${key}"; failing closed.`);
    }
    for (const u of extracted.urls) {
      if (rowMatchesTarget(targetKey, u)) totalRefs++;
    }
  }

  return totalRefs;
}

function countImageReferencesInMockRepo(asset: ResolvedManagedImage): number {
  const targetKey = asset.canonicalKey;
  let totalRefs = 0;

  for (const p of mockRepo.products) {
    if (rowMatchesTarget(targetKey, p.primary_image_url ?? p.image, p.primary_cloudinary_id)) {
      totalRefs++;
    }
    if (Array.isArray(p.images)) {
      for (const imgUrl of p.images) {
        if (rowMatchesTarget(targetKey, imgUrl)) totalRefs++;
      }
    }
  }

  for (const c of mockRepo.categories) {
    if (rowMatchesTarget(targetKey, c.image_url ?? c.image, c.cloudinary_public_id)) {
      totalRefs++;
    }
  }

  for (const b of mockRepo.brands) {
    if (rowMatchesTarget(targetKey, b.logo_url ?? b.logo, b.cloudinary_public_id)) {
      totalRefs++;
    }
  }

  for (const bn of mockRepo.banners) {
    if (rowMatchesTarget(targetKey, bn.image_url ?? bn.image, bn.cloudinary_public_id)) {
      totalRefs++;
    }
  }

  for (const t of mockRepo.testimonials) {
    if (rowMatchesTarget(targetKey, t.avatar_url ?? t.image, t.cloudinary_public_id)) {
      totalRefs++;
    }
  }

  for (const u of (mockRepo as any).users || []) {
    if (rowMatchesTarget(targetKey, u.avatar_url)) {
      totalRefs++;
    }
  }

  for (const oi of mockRepo.orderItems) {
    if (rowMatchesTarget(targetKey, oi.product_image)) {
      totalRefs++;
    }
  }

  for (const key of INSPECTED_SETTING_KEYS) {
    const cfg = mockRepo.siteSettings[key];
    if (cfg !== undefined) {
      const extracted = extractAllowlistedSettingImageUrls(key, cfg);
      if (extracted.uncertain) {
        throw new Error(`Malformed mock siteSettings JSON for "${key}"; failing closed.`);
      }
      for (const u of extracted.urls) {
        if (rowMatchesTarget(targetKey, u)) totalRefs++;
      }
    }
  }

  return totalRefs;
}

// =============================================================
// Safe Lifecycle Deletion API
// =============================================================

async function executeProviderDelete(
  asset: ResolvedManagedImage
): Promise<DeleteImageOutcome> {
  if (asset.provider === 'local') {
    if (!asset.relativePath) {
      return {
        key: asset.canonicalKey,
        provider: 'local',
        action: 'skipped_error',
        error: 'Missing canonical local relativePath.',
      };
    }
    const outcome = await deleteLocalUploadFile(asset.relativePath);
    if (outcome.status === 'deleted') {
      return { key: asset.canonicalKey, provider: 'local', action: 'deleted', refs: 0 };
    }
    if (outcome.status === 'missing') {
      return { key: asset.canonicalKey, provider: 'local', action: 'missing', refs: 0 };
    }
    return {
      key: asset.canonicalKey,
      provider: 'local',
      action: 'skipped_error',
      refs: 0,
      error: outcome.error,
    };
  }

  const outcome = await destroyCloudinaryAsset(asset.publicId);
  if (outcome.status === 'deleted') {
    return { key: asset.canonicalKey, provider: 'cloudinary', action: 'deleted', refs: 0 };
  }
  if (outcome.status === 'missing') {
    return { key: asset.canonicalKey, provider: 'cloudinary', action: 'missing', refs: 0 };
  }
  if (outcome.status === 'skipped') {
    return {
      key: asset.canonicalKey,
      provider: 'cloudinary',
      action: 'skipped_error',
      refs: 0,
      error: outcome.error || 'Cloudinary not configured or asset skipped.',
    };
  }
  return {
    key: asset.canonicalKey,
    provider: 'cloudinary',
    action: 'skipped_error',
    refs: 0,
    error: outcome.error,
  };
}

/**
 * Checks ALL database references under sorted two-layer locks before unlinking any
 * managed local or Cloudinary image asset. Fails closed on lock timeouts or DB errors.
 */
export async function deleteImagesIfUnreferenced(
  candidates: ImageCandidateInput[],
  options?: { dbMode?: 'auto' | 'live' | 'mock' }
): Promise<DeleteImageOutcome[]> {
  const assets = resolveCandidateAssets(candidates);
  if (assets.length === 0) return [];

  const canonicalKeys = assets.map((a) => a.canonicalKey);
  const mode = options?.dbMode ?? 'auto';
  const dbIsLive =
    mode === 'live'
      ? true
      : mode === 'mock'
        ? false
        : (await testDbConnection()).ok;

  if (!dbIsLive) {
    if (!isMockDataEnabled()) {
      console.warn(
        '[ImageLifecycle] Database unavailable during cleanup; failing closed and skipping deletion.'
      );
      return assets.map((asset) => ({
        key: asset.canonicalKey,
        provider: asset.provider,
        action: 'skipped_error',
        error: 'Database unavailable; fail-closed cleanup abort.',
      }));
    }

    return withInProcessImageLocks(canonicalKeys, async () => {
      const results: DeleteImageOutcome[] = [];
      for (const asset of assets) {
        try {
          if (testHooks?.onBeforeRefCheck) {
            await testHooks.onBeforeRefCheck(asset.canonicalKey);
          }
          const refs = countImageReferencesInMockRepo(asset);
          if (testHooks?.onAfterRefCheckBeforeDelete) {
            await testHooks.onAfterRefCheckBeforeDelete(asset.canonicalKey, refs);
          }
          if (refs > 0) {
            results.push({
              key: asset.canonicalKey,
              provider: asset.provider,
              action: 'skipped_referenced',
              refs,
            });
            continue;
          }
          results.push(await executeProviderDelete(asset));
        } catch (err: any) {
          console.error('[ImageLifecycle] Mock ref check failed, failing closed:', err);
          results.push({
            key: asset.canonicalKey,
            provider: asset.provider,
            action: 'skipped_error',
            error: err?.message || String(err),
          });
        }
      }
      return results;
    });
  }

  try {
    return await withDbConnectionAndImageLocks(canonicalKeys, async (conn) => {
      const results: DeleteImageOutcome[] = [];
      for (const asset of assets) {
        try {
          if (testHooks?.onBeforeRefCheck) {
            await testHooks.onBeforeRefCheck(asset.canonicalKey);
          }
          const refs = await countImageReferencesOnConnection(conn, asset);
          if (testHooks?.onAfterRefCheckBeforeDelete) {
            await testHooks.onAfterRefCheckBeforeDelete(asset.canonicalKey, refs);
          }
          if (refs > 0) {
            results.push({
              key: asset.canonicalKey,
              provider: asset.provider,
              action: 'skipped_referenced',
              refs,
            });
            continue;
          }
          results.push(await executeProviderDelete(asset));
        } catch (err: any) {
          console.error(
            `[ImageLifecycle] Reference verification failed for ${asset.canonicalKey}; failing closed:`,
            err?.message || err
          );
          results.push({
            key: asset.canonicalKey,
            provider: asset.provider,
            action: 'skipped_error',
            error: err?.message || String(err),
          });
        }
      }
      return results;
    });
  } catch (err: any) {
    const isLockErr = err instanceof ImageLockAcquisitionError;
    console.warn(
      `[ImageLifecycle] Cleanup aborted (${isLockErr ? 'lock timeout' : 'DB error'}); failing closed:`,
      err?.message || err
    );
    return assets.map((asset) => ({
      key: asset.canonicalKey,
      provider: asset.provider,
      action: isLockErr ? 'skipped_lock_failed' : 'skipped_error',
      error: err?.message || String(err),
    }));
  }
}

export function diffRemovedAssets(
  previousCandidates: ImageCandidateInput[],
  nextCandidates: ImageCandidateInput[]
): ResolvedManagedImage[] {
  const prevAssets = resolveCandidateAssets(previousCandidates);
  const nextKeys = new Set(
    resolveCandidateAssets(nextCandidates).map((a) => a.canonicalKey)
  );
  return prevAssets.filter((asset) => !nextKeys.has(asset.canonicalKey));
}

// =============================================================
// Dry-Run Orphan Scanner (Strictly Read-Only, No Deletions)
// =============================================================

async function collectAllReferencedCanonicalKeysOnConnection(
  conn: PoolConnection
): Promise<Set<string>> {
  const referencedKeys = new Set<string>();
  const addFromValues = (url?: unknown, id?: unknown) => {
    if (typeof url === 'string' && url.trim()) {
      const r = resolveManagedImage({ url });
      if (r) referencedKeys.add(r.canonicalKey);
    }
    if (typeof id === 'string' && id.trim()) {
      const r = resolveManagedImage({ publicId: id });
      if (r) referencedKeys.add(r.canonicalKey);
    }
  };

  const [userRows] = await conn.query<RowDataPacket[]>(
    `SELECT avatar_url FROM users WHERE avatar_url IS NOT NULL`
  );
  for (const r of userRows) addFromValues(r.avatar_url);

  const [productRows] = await conn.query<RowDataPacket[]>(
    `SELECT primary_image_url, primary_cloudinary_id FROM products WHERE primary_image_url IS NOT NULL OR primary_cloudinary_id IS NOT NULL`
  );
  for (const r of productRows) addFromValues(r.primary_image_url, r.primary_cloudinary_id);

  const [galleryRows] = await conn.query<RowDataPacket[]>(
    `SELECT image_url, cloudinary_public_id FROM product_images WHERE image_url IS NOT NULL OR cloudinary_public_id IS NOT NULL`
  );
  for (const r of galleryRows) addFromValues(r.image_url, r.cloudinary_public_id);

  const [categoryRows] = await conn.query<RowDataPacket[]>(
    `SELECT image_url, cloudinary_public_id FROM categories WHERE image_url IS NOT NULL OR cloudinary_public_id IS NOT NULL`
  );
  for (const r of categoryRows) addFromValues(r.image_url, r.cloudinary_public_id);

  const [brandRows] = await conn.query<RowDataPacket[]>(
    `SELECT logo_url, cloudinary_public_id FROM brands WHERE logo_url IS NOT NULL OR cloudinary_public_id IS NOT NULL`
  );
  for (const r of brandRows) addFromValues(r.logo_url, r.cloudinary_public_id);

  const [bannerRows] = await conn.query<RowDataPacket[]>(
    `SELECT image_url, cloudinary_public_id FROM banners WHERE image_url IS NOT NULL OR cloudinary_public_id IS NOT NULL`
  );
  for (const r of bannerRows) addFromValues(r.image_url, r.cloudinary_public_id);

  const [testimonialRows] = await conn.query<RowDataPacket[]>(
    `SELECT avatar_url, cloudinary_public_id FROM testimonials WHERE avatar_url IS NOT NULL OR cloudinary_public_id IS NOT NULL`
  );
  for (const r of testimonialRows) addFromValues(r.avatar_url, r.cloudinary_public_id);

  const [orderItemRows] = await conn.query<RowDataPacket[]>(
    `SELECT product_image FROM order_items WHERE product_image IS NOT NULL`
  );
  for (const r of orderItemRows) addFromValues(r.product_image);

  const [settingRows] = await conn.query<RowDataPacket[]>(
    `SELECT setting_key, config_json FROM site_settings WHERE setting_key IN ('logo_settings', 'global', 'repair_services')`
  );
  for (const r of settingRows) {
    const key = String(r.setting_key || '');
    const extracted = extractAllowlistedSettingImageUrls(key, r.config_json);
    if (extracted.uncertain) {
      throw new OrphanScanUnavailableError(
        `Cannot verify references in malformed site_settings "${key}"; aborting dry-run scan fail-closed.`
      );
    }
    for (const u of extracted.urls) addFromValues(u);
  }

  return referencedKeys;
}

function collectAllReferencedCanonicalKeysInMockRepo(): Set<string> {
  const referencedKeys = new Set<string>();
  const addFromValues = (url?: unknown, id?: unknown) => {
    if (typeof url === 'string' && url.trim()) {
      const r = resolveManagedImage({ url });
      if (r) referencedKeys.add(r.canonicalKey);
    }
    if (typeof id === 'string' && id.trim()) {
      const r = resolveManagedImage({ publicId: id });
      if (r) referencedKeys.add(r.canonicalKey);
    }
  };

  for (const p of mockRepo.products) {
    addFromValues(p.primary_image_url ?? p.image, p.primary_cloudinary_id);
    if (Array.isArray(p.images)) {
      for (const u of p.images) addFromValues(u);
    }
  }
  for (const c of mockRepo.categories) addFromValues(c.image_url ?? c.image, c.cloudinary_public_id);
  for (const b of mockRepo.brands) addFromValues(b.logo_url ?? b.logo, b.cloudinary_public_id);
  for (const bn of mockRepo.banners) addFromValues(bn.image_url ?? bn.image, bn.cloudinary_public_id);
  for (const t of mockRepo.testimonials) addFromValues(t.avatar_url ?? t.image, t.cloudinary_public_id);
  for (const u of (mockRepo as any).users || []) addFromValues(u.avatar_url);
  for (const oi of mockRepo.orderItems) addFromValues(oi.product_image);

  for (const key of INSPECTED_SETTING_KEYS) {
    const cfg = mockRepo.siteSettings[key];
    if (cfg !== undefined) {
      const extracted = extractAllowlistedSettingImageUrls(key, cfg);
      if (extracted.uncertain) {
        throw new OrphanScanUnavailableError(
          `Cannot verify references in mock siteSettings "${key}"; aborting dry-run scan fail-closed.`
        );
      }
      for (const u of extracted.urls) addFromValues(u);
    }
  }

  return referencedKeys;
}

export async function scanOrphanedUploadsDryRun(options?: {
  minAgeHours?: number;
  nowMs?: number;
}): Promise<OrphanScanReport> {
  const minAgeHours = Math.max(24, Number(options?.minAgeHours ?? 24) || 24);
  const nowMs = options?.nowMs ?? Date.now();

  const dbStatus = await testDbConnection();
  let referencedKeys: Set<string>;

  if (dbStatus.ok) {
    const conn = await getDbPool().getConnection();
    try {
      referencedKeys = await collectAllReferencedCanonicalKeysOnConnection(conn);
    } catch (err: any) {
      if (err instanceof OrphanScanUnavailableError) throw err;
      throw new OrphanScanUnavailableError(
        `Database reference query failed during orphan scan: ${err?.message || String(err)}`
      );
    } finally {
      conn.release();
    }
  } else if (isMockDataEnabled()) {
    referencedKeys = collectAllReferencedCanonicalKeysInMockRepo();
  } else {
    throw new OrphanScanUnavailableError(
      'Database unavailable; dry-run orphan scan aborted fail-closed.'
    );
  }

  const uploadsRoot = getUploadsRootDir();
  const files: OrphanScanFileReport[] = [];

  let rootExists = true;
  let realUploadsRoot = '';
  try {
    const rootStat = await fs.lstat(uploadsRoot);
    if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
      rootExists = false;
    } else {
      realUploadsRoot = await fs.realpath(uploadsRoot);
    }
  } catch (err: any) {
    if (err?.code === 'ENOENT') {
      rootExists = false;
    } else {
      throw err;
    }
  }

  if (rootExists && realUploadsRoot) {
    const topEntries = await fs.readdir(realUploadsRoot, { withFileTypes: true });
    for (const dirEntry of topEntries) {
      if (!dirEntry.isDirectory() || dirEntry.isSymbolicLink()) continue;
      if (dirEntry.name.startsWith('.')) continue;

      const folderName = dirEntry.name.toLowerCase();
      if (
        PRIVATE_UPLOAD_FOLDERS.has(folderName) ||
        !ALLOWED_PUBLIC_UPLOAD_FOLDERS.has(folderName)
      ) {
        continue;
      }

      const folderPath = path.resolve(realUploadsRoot, dirEntry.name);
      if (!folderPath.startsWith(realUploadsRoot + path.sep)) continue;

      const realFolderPath = await fs.realpath(folderPath).catch(() => null);
      if (!realFolderPath || !realFolderPath.startsWith(realUploadsRoot + path.sep)) {
        continue;
      }

      const fileEntries = await fs.readdir(realFolderPath, { withFileTypes: true });
      for (const fileEntry of fileEntries) {
        if (!fileEntry.isFile() || fileEntry.isSymbolicLink()) continue;
        if (fileEntry.name.startsWith('.')) continue;

        const filePath = path.resolve(realFolderPath, fileEntry.name);
        if (!filePath.startsWith(realFolderPath + path.sep)) continue;

        const realFilePath = await fs.realpath(filePath).catch(() => null);
        if (!realFilePath || !realFilePath.startsWith(realFolderPath + path.sep)) {
          continue;
        }

        const stat = await fs.stat(realFilePath);
        const ageHours = Math.max(0, (nowMs - stat.mtimeMs) / (1000 * 60 * 60));
        const canonicalKey = `local:${folderName}/${fileEntry.name}`;
        const publicRelativePath = `/uploads/${folderName}/${fileEntry.name}`;

        let status: OrphanScanFileReport['status'];
        if (referencedKeys.has(canonicalKey)) {
          status = 'referenced';
        } else if (ageHours < minAgeHours) {
          status = 'protected_recent';
        } else {
          status = 'orphan_dry_run_only';
        }

        files.push({
          path: publicRelativePath,
          folder: folderName,
          sizeBytes: stat.size,
          mtimeIso: new Date(stat.mtimeMs).toISOString(),
          ageHours: Math.round(ageHours * 100) / 100,
          status,
        });
      }
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));

  let referencedCount = 0;
  let protectedRecentCount = 0;
  let orphanDryRunCount = 0;
  let totalOrphanBytes = 0;

  for (const f of files) {
    if (f.status === 'referenced') referencedCount++;
    else if (f.status === 'protected_recent') protectedRecentCount++;
    else {
      orphanDryRunCount++;
      totalOrphanBytes += f.sizeBytes;
    }
  }

  return {
    mode: 'dry_run',
    scannedAt: new Date(nowMs).toISOString(),
    minAgeHours,
    summary: {
      totalFilesScanned: files.length,
      referencedCount,
      protectedRecentCount,
      orphanDryRunCount,
      totalOrphanBytes,
      excludedFolders: Array.from(PRIVATE_UPLOAD_FOLDERS).sort(),
    },
    files,
  };
}
