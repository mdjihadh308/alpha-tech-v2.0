import { apiFetch } from '@/lib/apiClient';

/**
 * Maps collection names to authoritative backend REST endpoints.
 */
function resolveEndpoint(collection: string): string {
  const map: Record<string, string> = {
    products: '/api/products',
    categories: '/api/categories',
    subcategories: '/api/subcategories',
    brands: '/api/brands',
    orders: '/api/orders',
    users: '/api/users',
    deliveryAreas: '/api/delivery-areas',
    delivery_areas: '/api/delivery-areas',
    coupons: '/api/coupons',
    banners: '/api/banners',
    heroSlides: '/api/banners',
    testimonials: '/api/testimonials',
    units: '/api/units',
    measurement_units: '/api/units',
    siteConfig: '/api/settings/global',
    logo_settings: '/api/settings/logo_settings',
    whatsapp_settings: '/api/settings/whatsapp_settings',
  };
  return map[collection] || `/api/collections/${collection}`;
}

function emitCollectionUpdate(collection: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(`cms-update-${collection}`));
  if (collection === 'banners') {
    window.dispatchEvent(new CustomEvent('cms-update-heroSlides'));
  } else if (collection === 'heroSlides') {
    window.dispatchEvent(new CustomEvent('cms-update-banners'));
  } else if (collection === 'units') {
    window.dispatchEvent(new CustomEvent('cms-update-measurement_units'));
  } else if (collection === 'measurement_units') {
    window.dispatchEvent(new CustomEvent('cms-update-units'));
  } else if (collection === 'deliveryAreas') {
    window.dispatchEvent(new CustomEvent('cms-update-delivery_areas'));
  } else if (collection === 'subcategories' || collection === 'brands') {
    window.dispatchEvent(new CustomEvent('cms-update-categories'));
  }
}

const SINGLETON_SETTINGS = new Set(['siteConfig', 'logo_settings', 'whatsapp_settings']);
const ADMIN_SETTINGS_ENDPOINTS: Record<string, string> = {
  siteConfig: '/api/admin/settings/global',
  logo_settings: '/api/admin/settings/logo_settings',
  whatsapp_settings: '/api/admin/settings/whatsapp_settings',
};

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CollectionQueryOptions {
  includeDisabled?: boolean;
  page?: number;
  limit?: number;
  search?: string;
}

function buildCollectionUrl(collection: string, options?: CollectionQueryOptions): string {
  const endpoint = resolveEndpoint(collection);
  const params = new URLSearchParams();
  if (options?.includeDisabled) params.set('includeDisabled', '1');
  if (options?.page && options.page > 0) params.set('page', String(options.page));
  if (options?.limit && options.limit > 0) params.set('limit', String(options.limit));
  if (options?.search && options.search.trim()) params.set('search', options.search.trim());
  const qs = params.toString();
  return qs ? `${endpoint}?${qs}` : endpoint;
}

/**
 * Standard REST API Client Service for Alpha Tech Admin & CMS.
 * All persistence is performed against Node.js/Express backend endpoints.
 */
export const cmsApiService = {
  async getDoc<T = any>(collection: string, id: string): Promise<T | null> {
    const base = resolveEndpoint(collection);
    const url = SINGLETON_SETTINGS.has(collection)
      ? ADMIN_SETTINGS_ENDPOINTS[collection] || base
      : `${base}/${id}`;
    const res = await apiFetch<any>(url);
    if (res?.success && res.data) {
      return res.data as T;
    }
    return null;
  },

  async getCollectionPage<T = any>(
    collection: string,
    options?: CollectionQueryOptions
  ): Promise<{ data: T[]; meta: PaginationMeta }> {
    const url = buildCollectionUrl(collection, options);
    const res = await apiFetch<any>(url);
    const data = res?.success && Array.isArray(res.data) ? (res.data as T[]) : [];
    const fallbackLimit = options?.limit || 20;
    const meta: PaginationMeta = res?.meta
      ? {
          page: Number(res.meta.page) || 1,
          limit: Number(res.meta.limit) || fallbackLimit,
          total: Number(res.meta.total) || data.length,
          totalPages: Math.max(1, Number(res.meta.totalPages) || 1),
        }
      : {
          page: options?.page || 1,
          limit: fallbackLimit,
          total: data.length,
          totalPages: 1,
        };
    return { data, meta };
  },

  async getCollection<T = any>(collection: string, options?: CollectionQueryOptions): Promise<T[]> {
    const { data } = await cmsApiService.getCollectionPage<T>(collection, options);
    return data;
  },

  async addDoc(collection: string, data: any): Promise<{ id: string }> {
    const endpoint = resolveEndpoint(collection);
    const res = await apiFetch<any>(endpoint, {
      method: 'POST',
      body: JSON.stringify(data),
    });
    emitCollectionUpdate(collection);
    if (res?.success && res.data?.id) {
      return { id: res.data.id };
    }
    return { id: res?.data?.id || `item-${Date.now()}` };
  },

  async updateDoc(collection: string, id: string, data: any): Promise<void> {
    const base = resolveEndpoint(collection);
    const url = SINGLETON_SETTINGS.has(collection) ? base : `${base}/${id}`;
    await apiFetch(url, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    emitCollectionUpdate(collection);
  },

  async deleteDoc(collection: string, id: string): Promise<void> {
    const base = resolveEndpoint(collection);
    await apiFetch(`${base}/${id}`, {
      method: 'DELETE',
    });
    emitCollectionUpdate(collection);
  },

  async upsertDoc(collection: string, id: string, data: any): Promise<void> {
    const base = resolveEndpoint(collection);
    const url = SINGLETON_SETTINGS.has(collection) ? base : `${base}/${id}`;
    await apiFetch(url, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
    emitCollectionUpdate(collection);
  },

  async updateSubcategoryBrands(
    subcategoryId: string,
    brands: Array<{ brand_id: string; display_order: number; enabled: boolean }>
  ): Promise<void> {
    await apiFetch(`/api/subcategories/${subcategoryId}/brands`, {
      method: 'PUT',
      body: JSON.stringify({ brands }),
    });
    emitCollectionUpdate('subcategories');
  },

  /**
   * Fetches the current collection from the REST API and listens for mutation updates.
   */
  subscribeCollection<T = any>(
    collection: string,
    callback: (data: T[], meta?: PaginationMeta) => void,
    options?: CollectionQueryOptions & { onError?: (error: Error) => void }
  ) {
    let isSubscribed = true;

    const handleFetchError = (err: unknown) => {
      const normalized = err instanceof Error ? err : new Error(String(err || `Failed to load ${collection}`));
      console.error(`[cmsApiService] Error loading "${collection}":`, normalized);
      if (isSubscribed) {
        options?.onError?.(normalized);
      }
    };

    cmsApiService
      .getCollectionPage<T>(collection, options)
      .then(({ data, meta }) => {
        if (isSubscribed) {
          callback(data, meta);
        }
      })
      .catch(handleFetchError);

    const eventName = `cms-update-${collection}`;
    const listener = () => {
      if (isSubscribed) {
        cmsApiService
          .getCollectionPage<T>(collection, options)
          .then(({ data, meta }) => {
            if (isSubscribed) callback(data, meta);
          })
          .catch(handleFetchError);
      }
    };

    window.addEventListener(eventName, listener);

    return () => {
      isSubscribed = false;
      window.removeEventListener(eventName, listener);
    };
  },
};
