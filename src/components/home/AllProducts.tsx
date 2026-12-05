import { useState, useEffect, useMemo, useCallback } from 'react';
import { ArrowLeft, Loader2, PackageOpen, RefreshCw } from 'lucide-react';
import { Product } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { apiFetch } from '@/lib/apiClient';
import { mapProduct } from '@/lib/mappers';
import { LEGACY_GROCERY_CATEGORIES } from '@/lib/siteDefaults';
import ProductCard from '@/components/common/ProductCard';
import { ProductGridSkeleton } from '@/components/common/ProductSkeleton';
import { Button, EmptyState } from '@/components/ui';

interface AllProductsProps {
  onQuickView: (product: Product) => void;
  onProductClick: (product: Product) => void;
  onBuyNow?: (product: Product) => void;
  onBack: () => void;
  searchQuery?: string;
}

export default function AllProducts({
  onQuickView,
  onProductClick,
  onBuyNow,
  onBack,
  searchQuery = '',
}: AllProductsProps) {
  const {
    products,
    loading,
    error,
    retrySync,
    hasMoreProducts,
    productsMeta,
    loadingMoreProducts,
    loadMoreProducts,
  } = useStoreData();
  const { language, t } = useLanguage();

  const [serverSearchResults, setServerSearchResults] = useState<Product[] | null>(null);
  const [serverPage, setServerPage] = useState(1);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [serverTotal, setServerTotal] = useState(0);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const useServerSearch = hasMoreProducts && normalizedQuery.length > 0;

  const fetchServerSearch = useCallback(
    async (pageNum: number, append: boolean) => {
      setServerLoading(true);
      setServerError(null);
      try {
        const qs = new URLSearchParams({
          page: String(pageNum),
          limit: '40',
          summary: '1',
          search: searchQuery.trim(),
        });
        const res = await apiFetch(`/api/products?${qs.toString()}`);
        if (!res?.success || !Array.isArray(res.data)) {
          throw new Error(res?.error?.message || 'Failed to search catalog');
        }
        const mapped = res.data
          .map(mapProduct)
          .filter(
            (p) =>
              p.enabled !== false &&
              p.status !== 'Inactive' &&
              p.status !== 'Draft' &&
              !LEGACY_GROCERY_CATEGORIES.has((p.category || '').toLowerCase())
          );

        setServerSearchResults((prev) => {
          if (!append || !prev) return mapped;
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const item of mapped) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setServerPage(Number(res.meta?.page || pageNum));
        setServerTotalPages(Math.max(1, Number(res.meta?.totalPages || 1)));
        setServerTotal(Number(res.meta?.total ?? mapped.length));
      } catch (err: any) {
        setServerError(err?.message || 'Unable to search products right now.');
      } finally {
        setServerLoading(false);
      }
    },
    [searchQuery]
  );

  useEffect(() => {
    if (!useServerSearch) {
      setServerSearchResults(null);
      setServerError(null);
      setServerPage(1);
      setServerTotalPages(1);
      setServerTotal(0);
      return;
    }
    void fetchServerSearch(1, false);
  }, [useServerSearch, fetchServerSearch]);

  const filteredProducts = useMemo(() => {
    if (useServerSearch && serverSearchResults !== null) {
      return serverSearchResults;
    }
    if (!normalizedQuery) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(normalizedQuery) ||
        (p.name_bn && p.name_bn.toLowerCase().includes(normalizedQuery)) ||
        (p.sku && p.sku.toLowerCase().includes(normalizedQuery)) ||
        (p.category && p.category.toLowerCase().includes(normalizedQuery)) ||
        (p.subcategory && p.subcategory.toLowerCase().includes(normalizedQuery)) ||
        (p.brand && p.brand.toLowerCase().includes(normalizedQuery)) ||
        (p.tags && p.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery)))
    );
  }, [useServerSearch, serverSearchResults, normalizedQuery, products]);

  const displayCount = useServerSearch
    ? serverTotal || filteredProducts.length
    : !normalizedQuery && productsMeta.total > filteredProducts.length
      ? productsMeta.total
      : filteredProducts.length;

  const canLoadMore = useServerSearch
    ? serverPage < serverTotalPages
    : !normalizedQuery && hasMoreProducts;

  const isLoadingView = loading || (useServerSearch && serverLoading && serverSearchResults === null);

  return (
    <div className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 ${language === 'bn' ? 'font-bn' : ''}`}>
      <Button
        variant="outline"
        size="sm"
        onClick={onBack}
        leftIcon={<ArrowLeft size={15} />}
        className="mb-6"
      >
        {t('back_to_home')}
      </Button>

      <div className="mb-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl md:text-4xl font-extrabold text-[#0F172A] tracking-tight">
            {language === 'en' ? 'All Tech Hardware & Peripherals' : 'সকল টেক হার্ডওয়্যার ও গ্যাজেট'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 tabular-nums">
            {language === 'en'
              ? `Explore ${displayCount} genuine tech products in stock with official warranty`
              : `অফিসিয়াল ওয়্যারেন্টিসহ ${displayCount}টি আসল প্রযুক্তি পণ্য`}
          </p>
        </div>
      </div>

      {(error || serverError) && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3">
          <span>{serverError || error}</span>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw size={12} />}
            onClick={() => (serverError && useServerSearch ? void fetchServerSearch(1, false) : retrySync())}
          >
            {language === 'en' ? 'Retry' : 'আবার চেষ্টা'}
          </Button>
        </div>
      )}

      {isLoadingView ? (
        <ProductGridSkeleton
          count={10}
          columnsClassName="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 lg:gap-5"
          showBuyNow={Boolean(onBuyNow)}
          label={language === 'en' ? 'Loading products...' : 'পণ্য লোড হচ্ছে...'}
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={<PackageOpen size={28} />}
          title={language === 'en' ? 'No matching products found' : 'কোনো পণ্য খুঁজে পাওয়া যায়নি'}
          description={
            language === 'en'
              ? 'Try another search term or return to the store catalog.'
              : 'অন্য কোনো কীওয়ার্ড দিয়ে খুঁজুন অথবা হোমে ফিরে যান।'
          }
          actionLabel={t('back_to_home')}
          onAction={onBack}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 lg:gap-5">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={onQuickView}
                onProductClick={onProductClick}
                onBuyNow={onBuyNow}
              />
            ))}
          </div>

          {canLoadMore && (
            <div className="mt-8 flex justify-center">
              <Button
                variant="outline"
                size="md"
                disabled={loadingMoreProducts || serverLoading}
                onClick={() => {
                  if (useServerSearch) {
                    void fetchServerSearch(serverPage + 1, true);
                  } else {
                    void loadMoreProducts();
                  }
                }}
                leftIcon={
                  loadingMoreProducts || serverLoading ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : undefined
                }
              >
                {loadingMoreProducts || serverLoading
                  ? language === 'en'
                    ? 'Loading more...'
                    : 'আরও লোড হচ্ছে...'
                  : language === 'en'
                    ? 'Load More Products'
                    : 'আরও পণ্য দেখুন'}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
