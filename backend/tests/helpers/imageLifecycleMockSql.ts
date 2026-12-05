import crypto from 'node:crypto';

export interface ImageLifecycleMockState {
  users?: any[];
  products?: any[];
  product_images?: any[];
  categories?: any[];
  brands?: any[];
  banners?: any[];
  testimonials?: any[];
  order_items?: any[];
  site_settings?: Record<string, any> | Array<{ setting_key: string; config_json: any }>;
}

/**
 * Unescapes MySQL LIKE pattern with ESCAPE '!' (e.g. "%uploads/...!_file%") and performs substring match.
 */
function matchesLikePattern(value: unknown, pattern: unknown): boolean {
  if (typeof value !== 'string' || !value) return false;
  if (typeof pattern !== 'string') return false;
  let token = pattern;
  if (token.startsWith('%')) token = token.slice(1);
  if (token.endsWith('%')) token = token.slice(0, -1);
  token = token.replace(/!([!%_])/g, '$1');
  if (!token) return true;
  return value.toLowerCase().includes(token.toLowerCase());
}

function getSiteSettingRows(state: ImageLifecycleMockState): Array<{ setting_key: string; config_json: any }> {
  const keys = new Set(['logo_settings', 'global', 'repair_services']);
  if (!state.site_settings) return [];
  if (Array.isArray(state.site_settings)) {
    return state.site_settings.filter((r) => keys.has(String(r.setting_key)));
  }
  const rows: Array<{ setting_key: string; config_json: any }> = [];
  for (const key of keys) {
    if (state.site_settings[key] !== undefined) {
      rows.push({
        setting_key: key,
        config_json: state.site_settings[key],
      });
    }
  }
  return rows;
}

export class MockAdvisoryLockRegistry {
  private readonly held = new Map<string, string>();
  public lockLog: Array<{ op: 'GET_LOCK' | 'RELEASE_LOCK'; key: string; lockHash: string; connId: string; acquired?: number }> = [];
  public forceTimeoutKeys = new Set<string>();
  public forceFailReleaseKeys = new Set<string>();

  private hashKey(rawKey: string): string {
    return crypto.createHash('sha256').update(`alphatech:img:${rawKey}`).digest('hex');
  }

  getLockSync(rawKey: string, connId: string): number {
    if (this.forceTimeoutKeys.has(rawKey)) {
      const lockHash = this.hashKey(rawKey);
      this.lockLog.push({ op: 'GET_LOCK', key: rawKey, lockHash, connId, acquired: 0 });
      return 0;
    }
    const lockHash = this.hashKey(rawKey);
    const holder = this.held.get(lockHash);
    if (!holder || holder === connId) {
      this.held.set(lockHash, connId);
      this.lockLog.push({ op: 'GET_LOCK', key: rawKey, lockHash, connId, acquired: 1 });
      return 1;
    }
    this.lockLog.push({ op: 'GET_LOCK', key: rawKey, lockHash, connId, acquired: 0 });
    return 0;
  }

  releaseLockSync(rawKey: string, connId: string): number {
    if (this.forceFailReleaseKeys.has(rawKey)) {
      throw new Error(`Simulated RELEASE_LOCK connection error for ${rawKey}`);
    }
    const lockHash = this.hashKey(rawKey);
    const holder = this.held.get(lockHash);
    if (holder === connId) {
      this.held.delete(lockHash);
      this.lockLog.push({ op: 'RELEASE_LOCK', key: rawKey, lockHash, connId, acquired: 1 });
      return 1;
    }
    this.lockLog.push({ op: 'RELEASE_LOCK', key: rawKey, lockHash, connId, acquired: 0 });
    return 0;
  }

  releaseAllForConn(connId: string): void {
    for (const [hash, holder] of this.held.entries()) {
      if (holder === connId) {
        this.held.delete(hash);
      }
    }
  }

  activeLockCount(): number {
    return this.held.size;
  }
}

/**
 * Handles advisory locks & all cross-table image reference verification SQL queries
 * issued by imageLifecycleService.ts. Returns `[rows, fields]` when matched, or `null` if unmatched.
 */
export function handleImageLifecycleSql(
  sqlRaw: string,
  params: any[] = [],
  state: ImageLifecycleMockState,
  options?: {
    lockRegistry?: MockAdvisoryLockRegistry;
    connId?: string;
  }
): [any, any[]] | null {
  const sql = sqlRaw.replace(/\s+/g, ' ').trim();
  const connId = options?.connId ?? 'default-conn';

  // Advisory locks
  if (sql.startsWith("SELECT GET_LOCK(SHA2(CONCAT('alphatech:img:', ?), 256), ?) AS acquired")) {
    const key = String(params[0] ?? '');
    const acquired = options?.lockRegistry ? options.lockRegistry.getLockSync(key, connId) : 1;
    return [[{ acquired }], []];
  }

  if (sql.startsWith("SELECT RELEASE_LOCK(SHA2(CONCAT('alphatech:img:', ?), 256)) AS released")) {
    const key = String(params[0] ?? '');
    const released = options?.lockRegistry ? options.lockRegistry.releaseLockSync(key, connId) : 1;
    return [[{ released }], []];
  }

  // Targeted reference checks (countImageReferencesOnConnection)
  if (sql.startsWith('SELECT avatar_url AS ref_val FROM users WHERE avatar_url LIKE ?')) {
    const rows = (state.users || [])
      .filter((u) => matchesLikePattern(u.avatar_url, params[0]))
      .map((u) => ({ ref_val: u.avatar_url }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT primary_image_url AS ref_url, primary_cloudinary_id AS ref_id FROM products WHERE')) {
    const rows = (state.products || [])
      .filter(
        (p) =>
          matchesLikePattern(p.primary_image_url ?? p.image, params[0]) ||
          matchesLikePattern(p.primary_cloudinary_id, params[1])
      )
      .map((p) => ({
        ref_url: p.primary_image_url ?? p.image ?? null,
        ref_id: p.primary_cloudinary_id ?? null,
      }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT image_url AS ref_url, cloudinary_public_id AS ref_id FROM product_images WHERE')) {
    const rows = (state.product_images || [])
      .filter(
        (pi) =>
          matchesLikePattern(pi.image_url, params[0]) ||
          matchesLikePattern(pi.cloudinary_public_id, params[1])
      )
      .map((pi) => ({
        ref_url: pi.image_url ?? null,
        ref_id: pi.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT image_url AS ref_url, cloudinary_public_id AS ref_id FROM categories WHERE')) {
    const rows = (state.categories || [])
      .filter(
        (c) =>
          matchesLikePattern(c.image_url ?? c.image, params[0]) ||
          matchesLikePattern(c.cloudinary_public_id, params[1])
      )
      .map((c) => ({
        ref_url: c.image_url ?? c.image ?? null,
        ref_id: c.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT logo_url AS ref_url, cloudinary_public_id AS ref_id FROM brands WHERE')) {
    const rows = (state.brands || [])
      .filter(
        (b) =>
          matchesLikePattern(b.logo_url ?? b.logo, params[0]) ||
          matchesLikePattern(b.cloudinary_public_id, params[1])
      )
      .map((b) => ({
        ref_url: b.logo_url ?? b.logo ?? null,
        ref_id: b.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT image_url AS ref_url, cloudinary_public_id AS ref_id FROM banners WHERE')) {
    const rows = (state.banners || [])
      .filter(
        (b) =>
          matchesLikePattern(b.image_url ?? b.image, params[0]) ||
          matchesLikePattern(b.cloudinary_public_id, params[1])
      )
      .map((b) => ({
        ref_url: b.image_url ?? b.image ?? null,
        ref_id: b.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT avatar_url AS ref_url, cloudinary_public_id AS ref_id FROM testimonials WHERE')) {
    const rows = (state.testimonials || [])
      .filter(
        (t) =>
          matchesLikePattern(t.avatar_url ?? t.image, params[0]) ||
          matchesLikePattern(t.cloudinary_public_id, params[1])
      )
      .map((t) => ({
        ref_url: t.avatar_url ?? t.image ?? null,
        ref_id: t.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql.startsWith('SELECT product_image AS ref_val FROM order_items WHERE product_image LIKE ?')) {
    const rows = (state.order_items || [])
      .filter((oi) => matchesLikePattern(oi.product_image, params[0]))
      .map((oi) => ({ ref_val: oi.product_image }));
    return [rows, []];
  }

  if (sql.startsWith("SELECT setting_key, config_json FROM site_settings WHERE setting_key IN ('logo_settings', 'global', 'repair_services')")) {
    return [getSiteSettingRows(state), []];
  }

  // Full-table reference scan queries (collectAllReferencedCanonicalKeysOnConnection)
  if (sql === 'SELECT avatar_url FROM users WHERE avatar_url IS NOT NULL') {
    const rows = (state.users || [])
      .filter((u) => u.avatar_url != null)
      .map((u) => ({ avatar_url: u.avatar_url }));
    return [rows, []];
  }

  if (sql === 'SELECT primary_image_url, primary_cloudinary_id FROM products WHERE primary_image_url IS NOT NULL OR primary_cloudinary_id IS NOT NULL') {
    const rows = (state.products || [])
      .filter((p) => (p.primary_image_url ?? p.image) != null || p.primary_cloudinary_id != null)
      .map((p) => ({
        primary_image_url: p.primary_image_url ?? p.image ?? null,
        primary_cloudinary_id: p.primary_cloudinary_id ?? null,
      }));
    return [rows, []];
  }

  if (sql === 'SELECT image_url, cloudinary_public_id FROM product_images WHERE image_url IS NOT NULL OR cloudinary_public_id IS NOT NULL') {
    const rows = (state.product_images || [])
      .filter((pi) => pi.image_url != null || pi.cloudinary_public_id != null)
      .map((pi) => ({
        image_url: pi.image_url ?? null,
        cloudinary_public_id: pi.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql === 'SELECT image_url, cloudinary_public_id FROM categories WHERE image_url IS NOT NULL OR cloudinary_public_id IS NOT NULL') {
    const rows = (state.categories || [])
      .filter((c) => (c.image_url ?? c.image) != null || c.cloudinary_public_id != null)
      .map((c) => ({
        image_url: c.image_url ?? c.image ?? null,
        cloudinary_public_id: c.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql === 'SELECT logo_url, cloudinary_public_id FROM brands WHERE logo_url IS NOT NULL OR cloudinary_public_id IS NOT NULL') {
    const rows = (state.brands || [])
      .filter((b) => (b.logo_url ?? b.logo) != null || b.cloudinary_public_id != null)
      .map((b) => ({
        logo_url: b.logo_url ?? b.logo ?? null,
        cloudinary_public_id: b.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql === 'SELECT image_url, cloudinary_public_id FROM banners WHERE image_url IS NOT NULL OR cloudinary_public_id IS NOT NULL') {
    const rows = (state.banners || [])
      .filter((b) => (b.image_url ?? b.image) != null || b.cloudinary_public_id != null)
      .map((b) => ({
        image_url: b.image_url ?? b.image ?? null,
        cloudinary_public_id: b.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql === 'SELECT avatar_url, cloudinary_public_id FROM testimonials WHERE avatar_url IS NOT NULL OR cloudinary_public_id IS NOT NULL') {
    const rows = (state.testimonials || [])
      .filter((t) => (t.avatar_url ?? t.image) != null || t.cloudinary_public_id != null)
      .map((t) => ({
        avatar_url: t.avatar_url ?? t.image ?? null,
        cloudinary_public_id: t.cloudinary_public_id ?? null,
      }));
    return [rows, []];
  }

  if (sql === 'SELECT product_image FROM order_items WHERE product_image IS NOT NULL') {
    const rows = (state.order_items || [])
      .filter((oi) => oi.product_image != null)
      .map((oi) => ({ product_image: oi.product_image }));
    return [rows, []];
  }

  return null;
}
