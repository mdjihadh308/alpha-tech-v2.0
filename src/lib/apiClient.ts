// Centralized Frontend API Client with Memory Token Storage, Automatic Refresh, Auth-Epoch Isolation & GET Deduplication
import { Product } from '@/types';
import { mapProduct } from '@/lib/mappers';

interface RefreshSubscriber {
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}

let memoryAccessToken: string | null = null;
let authSessionEpoch = 1;
let isRefreshing = false;
let refreshSubscribers: RefreshSubscriber[] = [];
let activeRefreshPromise: Promise<string | null> | null = null;

const inFlightGetRequests = new Map<string, Promise<any>>();
const PRODUCT_DETAIL_TTL_MS = 60_000;
const productDetailCache = new Map<string, { data: Product; expiresAt: number }>();

export function getAuthSessionEpoch(): number {
  return authSessionEpoch;
}

export function setMemoryAccessToken(token: string | null) {
  if (token !== memoryAccessToken) {
    memoryAccessToken = token;
    authSessionEpoch += 1;
    inFlightGetRequests.clear();
  }
}

export function getMemoryAccessToken(): string | null {
  return memoryAccessToken;
}

export function invalidateProductDetailCache(idOrSlug?: string) {
  if (idOrSlug) {
    productDetailCache.delete(idOrSlug.trim().toLowerCase());
    return;
  }
  productDetailCache.clear();
}

export function resetAuthRequestState() {
  authSessionEpoch += 1;
  inFlightGetRequests.clear();
  productDetailCache.clear();
}

function getTokenFingerprint(token: string | null): string {
  if (!token) return 'anon';
  return `${token.length}:${token.slice(-12)}`;
}

function isUserScopedEndpoint(endpoint: string): boolean {
  return /\/api\/(auth\/me|cart|orders|payments|addresses|admin|wishlist|reviews\/my)/.test(endpoint);
}

function onRefreshed(token: string) {
  const subs = refreshSubscribers;
  refreshSubscribers = [];
  subs.forEach((sub) => sub.resolve(token));
}

function onRefreshFailed(err: unknown) {
  const subs = refreshSubscribers;
  refreshSubscribers = [];
  subs.forEach((sub) => sub.reject(err));
}

export interface ApiClientOptions extends RequestInit {
  skipAuthRefresh?: boolean;
  skipDedup?: boolean;
}

const API_BASE_URL = (
  typeof import.meta !== 'undefined' && (import.meta as any).env
    ? (import.meta as any).env.VITE_API_BASE_URL || ''
    : ''
).replace(/\/$/, '');

export async function refreshAccessToken(): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  const refreshEpoch = authSessionEpoch;
  isRefreshing = true;
  activeRefreshPromise = (async () => {
    try {
      const refreshRes = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
      });

      if (refreshEpoch !== authSessionEpoch) {
        const staleErr = new Error('Authentication state changed during token refresh.');
        onRefreshFailed(staleErr);
        return null;
      }

      if (refreshRes.ok) {
        const data = await refreshRes.json();
        const newAccessToken = data?.data?.accessToken;
        if (newAccessToken) {
          setMemoryAccessToken(newAccessToken);
          onRefreshed(newAccessToken);
          return newAccessToken as string;
        }
      }

      const sessionErr = Object.assign(new Error('Session expired. Please log in again.'), {
        status: refreshRes.status,
      });
      setMemoryAccessToken(null);
      onRefreshFailed(sessionErr);
      return null;
    } catch (err) {
      setMemoryAccessToken(null);
      onRefreshFailed(err);
      throw err;
    } finally {
      isRefreshing = false;
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

async function executeApiFetch<T = any>(endpoint: string, options: ApiClientOptions = {}): Promise<T> {
  const { skipAuthRefresh, skipDedup: _skipDedup, headers = {}, ...rest } = options;
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  const currentHeaders = new Headers(headers);
  if (!currentHeaders.has('Content-Type') && !(rest.body instanceof FormData)) {
    currentHeaders.set('Content-Type', 'application/json');
  }
  if (!currentHeaders.has('X-Requested-With')) {
    currentHeaders.set('X-Requested-With', 'XMLHttpRequest');
  }

  const token = getMemoryAccessToken();
  if (token && !currentHeaders.has('Authorization')) {
    currentHeaders.set('Authorization', `Bearer ${token}`);
  }

  const requestEpoch = authSessionEpoch;
  const isPrivateRequest = Boolean(token || currentHeaders.has('Authorization')) || isUserScopedEndpoint(endpoint);

  const response = await fetch(url, {
    ...rest,
    headers: currentHeaders,
    credentials: 'include',
  });

  if (isPrivateRequest && requestEpoch !== authSessionEpoch) {
    const staleErr = new Error('Session changed while request was in flight.') as any;
    staleErr.code = 'STALE_AUTH_EPOCH';
    throw staleErr;
  }

  // Handle 401 Unauthorized token expiration & refresh
  const isPublicAuthEndpoint = /\/api\/auth\/(login|register|refresh|logout|forgot-password|reset-password)/.test(endpoint);
  const isMeWithoutToken = /\/api\/auth\/me(?:\?|$)/.test(endpoint) && !token;
  if (response.status === 401 && !skipAuthRefresh && !isPublicAuthEndpoint && !isMeWithoutToken) {
    if (!isRefreshing) {
      const newAccessToken = await refreshAccessToken();
      if (!newAccessToken) {
        throw new Error('Session expired. Please log in again.');
      }

      const retryEpoch = authSessionEpoch;
      // Retry original request with new token
      currentHeaders.set('Authorization', `Bearer ${newAccessToken}`);
      const retryRes = await fetch(url, {
        ...rest,
        headers: currentHeaders,
        credentials: 'include',
      });
      if (retryEpoch !== authSessionEpoch) {
        const staleErr = new Error('Session changed while request was in flight.') as any;
        staleErr.code = 'STALE_AUTH_EPOCH';
        throw staleErr;
      }
      if (!retryRes.ok) {
        const errJson = await retryRes.json().catch(() => ({}));
        throw new Error(errJson?.error?.message || `API request failed with status ${retryRes.status}`);
      }
      return retryRes.json();
    } else {
      // Queue request while refresh is in progress
      return new Promise((resolve, reject) => {
        refreshSubscribers.push({
          resolve: async (newToken: string) => {
            const retryEpoch = authSessionEpoch;
            currentHeaders.set('Authorization', `Bearer ${newToken}`);
            try {
              const retryRes = await fetch(url, {
                ...rest,
                headers: currentHeaders,
                credentials: 'include',
              });
              if (retryEpoch !== authSessionEpoch) {
                const staleErr = new Error('Session changed while request was in flight.') as any;
                staleErr.code = 'STALE_AUTH_EPOCH';
                return reject(staleErr);
              }
              if (!retryRes.ok) {
                const errJson = await retryRes.json().catch(() => ({}));
                return reject(new Error(errJson?.error?.message || `API request failed with status ${retryRes.status}`));
              }
              resolve(await retryRes.json());
            } catch (e) {
              reject(e);
            }
          },
          reject,
        });
      });
    }
  }

  const json = await response.json().catch(() => ({}));

  if (isPrivateRequest && requestEpoch !== authSessionEpoch) {
    const staleErr = new Error('Session changed while response was parsed.') as any;
    staleErr.code = 'STALE_AUTH_EPOCH';
    throw staleErr;
  }

  if (!response.ok) {
    const errorMsg = json?.error?.message || json?.message || `Request failed with status ${response.status}`;
    const err = new Error(errorMsg) as any;
    err.status = response.status;
    err.code = json?.error?.code;
    throw err;
  }

  return json;
}

export async function apiFetch<T = any>(endpoint: string, options: ApiClientOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const canDedup = method === 'GET' && !options.signal && !options.skipDedup;

  if (!canDedup) {
    return executeApiFetch<T>(endpoint, options);
  }

  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
  const dedupKey = `${authSessionEpoch}::${getTokenFingerprint(getMemoryAccessToken())}::${url}`;

  const existing = inFlightGetRequests.get(dedupKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = executeApiFetch<T>(endpoint, options).finally(() => {
    if (inFlightGetRequests.get(dedupKey) === promise) {
      inFlightGetRequests.delete(dedupKey);
    }
  });

  inFlightGetRequests.set(dedupKey, promise);
  return promise;
}

export async function fetchProductDetail(
  idOrSlug: string,
  options?: { force?: boolean }
): Promise<Product> {
  const key = idOrSlug.trim().toLowerCase();
  if (!key) {
    throw new Error('Product identifier is required');
  }

  if (!options?.force) {
    const cached = productDetailCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
  }

  const res = await apiFetch(`/api/products/${encodeURIComponent(idOrSlug.trim())}`);
  if (!res?.success || !res?.data) {
    throw new Error(res?.error?.message || 'Unable to load full product details.');
  }

  const mapped = mapProduct(res.data);
  const expiresAt = Date.now() + PRODUCT_DETAIL_TTL_MS;
  productDetailCache.set(key, { data: mapped, expiresAt });
  if (mapped.id) {
    productDetailCache.set(mapped.id.trim().toLowerCase(), { data: mapped, expiresAt });
  }
  return mapped;
}

export async function fetchProtectedBlob(endpoint: string): Promise<{ blob: Blob; contentType: string; filename: string }> {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;
  const buildHeaders = (tokenOverride?: string | null) => {
    const h = new Headers({ 'X-Requested-With': 'XMLHttpRequest' });
    const t = tokenOverride ?? getMemoryAccessToken();
    if (t) h.set('Authorization', `Bearer ${t}`);
    return h;
  };

  let res = await fetch(url, {
    method: 'GET',
    headers: buildHeaders(),
    credentials: 'include',
  });

  if (res.status === 401) {
    const refreshRes = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (refreshRes.ok) {
      const data = await refreshRes.json().catch(() => ({}));
      const nextToken = data?.data?.accessToken;
      if (nextToken) {
        setMemoryAccessToken(nextToken);
        res = await fetch(url, {
          method: 'GET',
          headers: buildHeaders(nextToken),
          credentials: 'include',
        });
      }
    }
  }

  if (!res.ok) {
    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson?.error?.message || `Failed to load file (${res.status})`);
  }

  const blob = await res.blob();
  const contentType = res.headers.get('content-type') || blob.type || 'application/octet-stream';
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename="([^"]+)"/);
  return {
    blob,
    contentType,
    filename: match ? match[1] : 'payment-proof',
  };
}

export async function uploadFormDataWithProgress<T = any>(
  endpoint: string,
  formData: FormData,
  onProgress?: (percent: number) => void
): Promise<T> {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE_URL}${endpoint}`;

  const runAttempt = (tokenOverride?: string | null): Promise<{ status: number; json: any }> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

      const token = tokenOverride !== undefined ? tokenOverride : getMemoryAccessToken();
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }

      if (xhr.upload && onProgress) {
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable && evt.total > 0) {
            const pct = Math.min(100, Math.max(0, Math.round((evt.loaded / evt.total) * 100)));
            onProgress(pct);
          }
        };
      }

      xhr.onload = () => {
        let parsed: any = {};
        try {
          parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
        } catch {
          parsed = {};
        }
        resolve({ status: xhr.status, json: parsed });
      };

      xhr.onerror = () => {
        reject(new Error('Network error while uploading image.'));
      };

      xhr.onabort = () => {
        reject(new Error('Image upload was cancelled.'));
      };

      xhr.send(formData);
    });

  const requestEpoch = authSessionEpoch;
  let result = await runAttempt();

  if (requestEpoch !== authSessionEpoch) {
    const staleErr = new Error('Session changed while request was in flight.') as any;
    staleErr.code = 'STALE_AUTH_EPOCH';
    throw staleErr;
  }

  if (result.status === 401) {
    const newAccessToken = await refreshAccessToken();
    if (!newAccessToken) {
      throw new Error('Session expired. Please log in again.');
    }
    const retryEpoch = authSessionEpoch;
    onProgress?.(0);
    result = await runAttempt(newAccessToken);
    if (retryEpoch !== authSessionEpoch) {
      const staleErr = new Error('Session changed while request was in flight.') as any;
      staleErr.code = 'STALE_AUTH_EPOCH';
      throw staleErr;
    }
  }

  if (result.status < 200 || result.status >= 300) {
    const errorMsg =
      result.json?.error?.message ||
      result.json?.message ||
      `Upload failed with status ${result.status}`;
    const err = new Error(errorMsg) as any;
    err.status = result.status;
    err.code = result.json?.error?.code;
    throw err;
  }

  onProgress?.(100);
  return result.json as T;
}
