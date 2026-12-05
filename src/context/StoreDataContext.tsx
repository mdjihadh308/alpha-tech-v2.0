import React, { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef } from 'react';
import {
  Product,
  Category,
  Brand,
  HeroSlide,
  SiteConfig,
  WhatsAppSettings,
} from '@/types';
import { apiFetch, invalidateProductDetailCache } from '@/lib/apiClient';
import {
  mapBrand,
  mapCategory,
  mapHeroSlide,
  mapProduct,
} from '@/lib/mappers';
import {
  DEFAULT_SITE_CONFIG,
  LEGACY_GROCERY_CATEGORIES,
} from '@/lib/siteDefaults';

export interface ProductsPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const EMPTY_DELIVERY_AREAS: any[] = [];
const EMPTY_UNITS: any[] = [];

function isActiveStoreProduct(p: Product): boolean {
  return (
    p.enabled !== false &&
    p.status !== 'Inactive' &&
    p.status !== 'Draft' &&
    !LEGACY_GROCERY_CATEGORIES.has((p.category || '').toLowerCase())
  );
}

interface StoreDataContextValue {
  loading: boolean;
  error: string | null;
  categoriesLoading: boolean;
  categoriesError: string | null;
  bannersLoading: boolean;
  bannersError: string | null;
  retrySync: () => void;

  // Active storefront collections (filtered & sorted)
  products: Product[];
  flashDeals: Product[];
  categories: Category[];
  brands: Brand[];
  heroSlides: HeroSlide[];
  deliveryAreas: any[];
  measurementUnits: any[];

  // Server pagination metadata & progressive loading
  productsMeta: ProductsPaginationMeta;
  hasMoreProducts: boolean;
  loadingMoreProducts: boolean;
  loadMoreProducts: () => Promise<void>;

  // Raw DB collections
  allProducts: Product[];
  allCategories: Category[];
  allBrands: Brand[];

  // Merged Site Configuration & WhatsApp Settings
  siteConfig: SiteConfig;
  whatsappSettings: WhatsAppSettings | null;

  // True when DB returned docs vs defaults
  hasDbProducts: boolean;
}

const DEFAULT_META: ProductsPaginationMeta = {
  page: 1,
  limit: 40,
  total: 0,
  totalPages: 1,
};

const StoreDataContext = createContext<StoreDataContextValue | null>(null);

export function StoreDataProvider({ children }: { children: React.ReactNode }) {
  const [rawProducts, setRawProducts] = useState<Product[] | null>(null);
  const [rawFlashDeals, setRawFlashDeals] = useState<Product[]>([]);
  const [productsMeta, setProductsMeta] = useState<ProductsPaginationMeta>(DEFAULT_META);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);

  const [rawCategories, setRawCategories] = useState<Category[] | null>(null);
  const [rawBrands, setRawBrands] = useState<Brand[] | null>(null);
  const [rawHeroSlides, setRawHeroSlides] = useState<HeroSlide[] | null>(null);
  const [rawSiteConfig, setRawSiteConfig] = useState<Partial<SiteConfig> | null>(null);
  const [rawWhatsappSettings, setRawWhatsappSettings] = useState<WhatsAppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const [bannersLoading, setBannersLoading] = useState(true);
  const [bannersError, setBannersError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const loadMoreLockRef = useRef(false);

  const retrySync = useCallback(() => {
    invalidateProductDetailCache();
    setError(null);
    setCategoriesError(null);
    setBannersError(null);
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let isMounted = true;
    async function loadData() {
      setLoading(true);
      setCategoriesLoading(true);
      setBannersLoading(true);
      setError(null);
      setCategoriesError(null);
      setBannersError(null);
      let catFetchError: string | null = null;
      let bannerFetchError: string | null = null;
      try {
        const [
          prodsRes,
          flashRes,
          catsRes,
          brandsRes,
          bannersRes,
          settingsRes,
          whatsappRes,
        ] = await Promise.all([
          apiFetch('/api/products?page=1&limit=40&summary=1').catch(() => null),
          apiFetch('/api/products?flash_sale=1&limit=8&summary=1').catch(() => null),
          apiFetch('/api/categories').catch((err) => {
            catFetchError = err?.message || 'Unable to fetch categories from server.';
            return null;
          }),
          apiFetch('/api/brands').catch(() => null),
          apiFetch('/api/banners').catch((err) => {
            bannerFetchError = err?.message || 'Unable to fetch banners from server.';
            return null;
          }),
          apiFetch('/api/settings/global').catch(() => null),
          apiFetch('/api/settings/whatsapp_settings').catch(() => null),
        ]);

        if (isMounted) {
          if (prodsRes?.success && Array.isArray(prodsRes.data)) {
            const mapped = prodsRes.data.map(mapProduct);
            setRawProducts(mapped);
            const meta = prodsRes.meta;
            setProductsMeta({
              page: Number(meta?.page || 1),
              limit: Number(meta?.limit || 40),
              total: Number(meta?.total ?? mapped.length),
              totalPages: Math.max(1, Number(meta?.totalPages || 1)),
            });
          } else {
            setRawProducts([]);
            setProductsMeta(DEFAULT_META);
            setError('Database is unavailable. Please try again later.');
          }

          if (flashRes?.success && Array.isArray(flashRes.data)) {
            setRawFlashDeals(flashRes.data.map(mapProduct));
          } else {
            setRawFlashDeals([]);
          }

          if (catsRes?.success && Array.isArray(catsRes.data)) {
            setRawCategories(catsRes.data.map(mapCategory));
            setCategoriesError(null);
          } else {
            setRawCategories([]);
            setCategoriesError(catFetchError || 'Categories are currently unavailable.');
          }

          if (brandsRes?.success && Array.isArray(brandsRes.data)) {
            setRawBrands(brandsRes.data.map(mapBrand));
          } else {
            setRawBrands([]);
          }

          if (bannersRes?.success && Array.isArray(bannersRes.data)) {
            setRawHeroSlides(bannersRes.data.map(mapHeroSlide));
            setBannersError(null);
          } else {
            setRawHeroSlides([]);
            setBannersError(bannerFetchError || 'Promotional banners are currently unavailable.');
          }

          if (settingsRes?.success && settingsRes.data) {
            setRawSiteConfig(settingsRes.data);
          } else {
            setRawSiteConfig(DEFAULT_SITE_CONFIG);
          }

          if (whatsappRes?.success && whatsappRes.data && Object.keys(whatsappRes.data).length > 0) {
            setRawWhatsappSettings(whatsappRes.data as WhatsAppSettings);
          }
        }
      } catch (err: any) {
        if (isMounted) {
          setError('Database is unavailable. Please try again later.');
          setRawProducts([]);
          setRawFlashDeals([]);
          setProductsMeta(DEFAULT_META);
          setRawCategories([]);
          setCategoriesError(err?.message || 'Failed to load categories');
          setRawHeroSlides([]);
          setBannersError(err?.message || 'Failed to load banners');
          setRawBrands([]);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          setCategoriesLoading(false);
          setBannersLoading(false);
        }
      }
    }
    loadData();

    return () => {
      isMounted = false;
    };
  }, [version]);

  useEffect(() => {
    const onSiteConfigUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail === 'object') {
        setRawSiteConfig(detail);
      } else {
        retrySync();
      }
    };
    const onWhatsappUpdated = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail === 'object') {
        setRawWhatsappSettings(detail as WhatsAppSettings);
      } else {
        retrySync();
      }
    };
    const onProductsUpdated = () => {
      invalidateProductDetailCache();
      retrySync();
    };
    const onCatalogUpdated = () => retrySync();

    window.addEventListener('site-config-updated', onSiteConfigUpdated);
    window.addEventListener('cms-update-siteConfig', onCatalogUpdated);
    window.addEventListener('whatsapp-settings-updated', onWhatsappUpdated);
    window.addEventListener('cms-update-products', onProductsUpdated);
    window.addEventListener('cms-update-categories', onCatalogUpdated);
    window.addEventListener('cms-update-subcategories', onCatalogUpdated);
    window.addEventListener('cms-update-brands', onCatalogUpdated);
    window.addEventListener('cms-update-banners', onCatalogUpdated);

    return () => {
      window.removeEventListener('site-config-updated', onSiteConfigUpdated);
      window.removeEventListener('cms-update-siteConfig', onCatalogUpdated);
      window.removeEventListener('whatsapp-settings-updated', onWhatsappUpdated);
      window.removeEventListener('cms-update-products', onProductsUpdated);
      window.removeEventListener('cms-update-categories', onCatalogUpdated);
      window.removeEventListener('cms-update-subcategories', onCatalogUpdated);
      window.removeEventListener('cms-update-brands', onCatalogUpdated);
      window.removeEventListener('cms-update-banners', onCatalogUpdated);
    };
  }, [retrySync]);

  const hasMoreProducts =
    productsMeta.page < productsMeta.totalPages ||
    (productsMeta.total > 0 && (rawProducts?.length ?? 0) < productsMeta.total);

  const loadMoreProducts = useCallback(async () => {
    if (loadMoreLockRef.current || !hasMoreProducts) return;
    loadMoreLockRef.current = true;
    setLoadingMoreProducts(true);
    try {
      const nextPage = productsMeta.page + 1;
      const res = await apiFetch(
        `/api/products?page=${nextPage}&limit=${productsMeta.limit}&summary=1`
      );
      if (res?.success && Array.isArray(res.data)) {
        const nextMapped = res.data.map(mapProduct);
        setRawProducts((prev) => {
          const base = prev ?? [];
          const seen = new Set(base.map((item) => item.id));
          const merged = [...base];
          for (const item of nextMapped) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        if (res.meta) {
          setProductsMeta({
            page: Number(res.meta.page || nextPage),
            limit: Number(res.meta.limit || productsMeta.limit),
            total: Number(res.meta.total ?? productsMeta.total),
            totalPages: Math.max(1, Number(res.meta.totalPages || productsMeta.totalPages)),
          });
        }
      }
    } catch {
      // keep existing items intact; caller UI handles retry
    } finally {
      loadMoreLockRef.current = false;
      setLoadingMoreProducts(false);
    }
  }, [hasMoreProducts, productsMeta.page, productsMeta.limit, productsMeta.total, productsMeta.totalPages]);

  const allProducts = useMemo(() => rawProducts ?? [], [rawProducts]);

  const hasDbProducts = rawProducts !== null && rawProducts.length > 0;

  const products = useMemo(() => {
    const source = rawProducts ?? [];
    return source.filter(isActiveStoreProduct);
  }, [rawProducts]);

  const flashDeals = useMemo(() => {
    const combined = [...rawFlashDeals, ...(rawProducts ?? []).filter((p) => p.flash_sale)];
    const seen = new Set<string>();
    const result: Product[] = [];
    for (const item of combined) {
      if (!item.id || seen.has(item.id)) continue;
      if (!item.flash_sale || !isActiveStoreProduct(item)) continue;
      seen.add(item.id);
      result.push(item);
    }
    return result;
  }, [rawFlashDeals, rawProducts]);

  const allCategories = useMemo(() => rawCategories ?? [], [rawCategories]);

  const categories = useMemo(() => {
    const source = rawCategories ?? [];
    return source
      .filter(
        (cat) =>
          cat.enabled !== false &&
          Boolean(cat.name) &&
          !LEGACY_GROCERY_CATEGORIES.has(cat.name.toLowerCase())
      )
      .sort((a, b) => Number(a.order ?? 999) - Number(b.order ?? 999));
  }, [rawCategories]);

  const allBrands = useMemo(() => rawBrands ?? [], [rawBrands]);

  const brands = useMemo(() => {
    const source = rawBrands ?? [];
    return source
      .filter((b) => b.enabled !== false && Boolean(b.name))
      .sort((a, b) => Number(a.order ?? 999) - Number(b.order ?? 999));
  }, [rawBrands]);

  const heroSlides = useMemo(() => {
    const source = rawHeroSlides ?? [];
    return source
      .filter((s) => s.enabled !== false)
      .sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));
  }, [rawHeroSlides]);

  const siteConfig = useMemo<SiteConfig>(() => {
    if (!rawSiteConfig) return DEFAULT_SITE_CONFIG;
    return { ...DEFAULT_SITE_CONFIG, ...rawSiteConfig } as SiteConfig;
  }, [rawSiteConfig]);

  const value = useMemo<StoreDataContextValue>(
    () => ({
      loading,
      error,
      categoriesLoading,
      categoriesError,
      bannersLoading,
      bannersError,
      retrySync,
      products,
      flashDeals,
      categories,
      brands,
      heroSlides,
      deliveryAreas: EMPTY_DELIVERY_AREAS,
      measurementUnits: EMPTY_UNITS,
      productsMeta,
      hasMoreProducts,
      loadingMoreProducts,
      loadMoreProducts,
      allProducts,
      allCategories,
      allBrands,
      siteConfig,
      whatsappSettings: rawWhatsappSettings,
      hasDbProducts,
    }),
    [
      loading,
      error,
      categoriesLoading,
      categoriesError,
      bannersLoading,
      bannersError,
      retrySync,
      products,
      flashDeals,
      categories,
      brands,
      heroSlides,
      productsMeta,
      hasMoreProducts,
      loadingMoreProducts,
      loadMoreProducts,
      allProducts,
      allCategories,
      allBrands,
      siteConfig,
      rawWhatsappSettings,
      hasDbProducts,
    ]
  );

  return <StoreDataContext.Provider value={value}>{children}</StoreDataContext.Provider>;
}

export function useStoreData() {
  const ctx = useContext(StoreDataContext);
  if (!ctx) {
    throw new Error('useStoreData must be used inside StoreDataProvider');
  }
  return ctx;
}
