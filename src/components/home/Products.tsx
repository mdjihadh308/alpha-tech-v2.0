import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Loader2, PackageOpen, RefreshCw } from 'lucide-react';
import ProductCard from '@/components/common/ProductCard';
import { ProductGridSkeleton } from '@/components/common/ProductSkeleton';
import { Product } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { apiFetch } from '@/lib/apiClient';
import { mapProduct } from '@/lib/mappers';
import { LEGACY_GROCERY_CATEGORIES } from '@/lib/siteDefaults';
import { getCompareAtProductPrice, getEffectiveProductPrice } from '@/utils/currency';
import { Button, EmptyState } from '@/components/ui';

interface ProductsProps {
  searchQuery?: string;
  selectedCategory?: string;
  selectedSubcategory?: string;
  selectedBrand?: string;
  priceRange?: [number, number];
  dietaryPrefs?: string[];
  externalFilter?: string;
  onQuickView: (product: Product) => void;
  onProductClick: (product: Product) => void;
  onBuyNow?: (product: Product) => void;
  onCountUpdate?: (count: number) => void;
  onBrowseAll?: () => void;
  hasSidebar?: boolean;
}

export default function Products({
  searchQuery = '',
  selectedCategory = 'All',
  selectedSubcategory = 'All',
  selectedBrand = 'All',
  priceRange = [0, 200000],
  dietaryPrefs = [],
  externalFilter = 'All',
  onQuickView,
  onProductClick,
  onBuyNow,
  onCountUpdate,
  onBrowseAll,
  hasSidebar = false,
}: ProductsProps) {
  const {
    products,
    loading,
    error,
    retrySync,
    hasMoreProducts,
    loadingMoreProducts,
    loadMoreProducts,
  } = useStoreData();
  const [activeTab, setActiveTab] = useState('All');
  const { language, t } = useLanguage();

  // Server-backed filtered query state used only when the store catalog spans multiple pages
  const [serverProducts, setServerProducts] = useState<Product[] | null>(null);
  const [serverPage, setServerPage] = useState(1);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [serverLoading, setServerLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const gridClassName = hasSidebar
    ? 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 lg:gap-5'
    : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 lg:gap-5';

  useEffect(() => {
    setActiveTab('All');
  }, [selectedCategory, selectedSubcategory, selectedBrand, externalFilter]);

  const needsServerQuery = useMemo(() => {
    if (!hasMoreProducts) return false;
    return (
      selectedCategory !== 'All' ||
      selectedSubcategory !== 'All' ||
      selectedBrand !== 'All' ||
      searchQuery.trim() !== '' ||
      activeTab !== 'All' ||
      externalFilter === 'Flash Sale' ||
      externalFilter === 'New Arrivals'
    );
  }, [
    hasMoreProducts,
    selectedCategory,
    selectedSubcategory,
    selectedBrand,
    searchQuery,
    activeTab,
    externalFilter,
  ]);

  const fetchServerSlice = useCallback(
    async (targetPage: number, append: boolean) => {
      setServerLoading(true);
      setServerError(null);
      try {
        const qs = new URLSearchParams({
          page: String(targetPage),
          limit: '40',
          summary: '1',
        });
        if (selectedCategory !== 'All') qs.set('category', selectedCategory);
        if (selectedSubcategory !== 'All') qs.set('subcategory', selectedSubcategory);
        if (selectedBrand !== 'All') qs.set('brand', selectedBrand);
        if (searchQuery.trim()) qs.set('search', searchQuery.trim());
        if (activeTab === 'Featured') qs.set('featured', '1');
        if (activeTab === 'Best Sellers') qs.set('best_seller', '1');
        if (activeTab === 'New' || externalFilter === 'New Arrivals') qs.set('is_new', '1');
        if (externalFilter === 'Flash Sale') qs.set('flash_sale', '1');

        const res = await apiFetch(`/api/products?${qs.toString()}`);
        if (!res?.success || !Array.isArray(res.data)) {
          throw new Error(res?.error?.message || 'Failed to load filtered products');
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

        setServerProducts((prev) => {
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
        setServerPage(Number(res.meta?.page || targetPage));
        setServerTotalPages(Math.max(1, Number(res.meta?.totalPages || 1)));
      } catch (err: any) {
        setServerError(err?.message || 'Unable to filter products right now.');
      } finally {
        setServerLoading(false);
      }
    },
    [selectedCategory, selectedSubcategory, selectedBrand, searchQuery, activeTab, externalFilter]
  );

  useEffect(() => {
    if (!needsServerQuery) {
      setServerProducts(null);
      setServerError(null);
      setServerPage(1);
      setServerTotalPages(1);
      return;
    }
    void fetchServerSlice(1, false);
  }, [needsServerQuery, fetchServerSlice]);

  const sourceProducts = needsServerQuery && serverProducts !== null ? serverProducts : products;

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sourceProducts.filter((p) => {
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        (p.name_bn && p.name_bn.toLowerCase().includes(q)) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        p.category.toLowerCase().includes(q) ||
        (p.category_bn && p.category_bn.toLowerCase().includes(q)) ||
        (p.subcategory && p.subcategory.toLowerCase().includes(q)) ||
        (p.brand && p.brand.toLowerCase().includes(q)) ||
        (p.tags && p.tags.some((tag) => tag.toLowerCase().includes(q))) ||
        (p.description && p.description.toLowerCase().includes(q));

      const matchesCategory =
        selectedCategory === 'All' ||
        (p.category && p.category.toLowerCase() === selectedCategory.toLowerCase());

      const matchesSubcategory =
        selectedSubcategory === 'All' ||
        (!!p.subcategory && p.subcategory.toLowerCase() === selectedSubcategory.toLowerCase());

      const matchesBrand =
        selectedBrand === 'All' ||
        (!!p.brand && p.brand.toLowerCase() === selectedBrand.toLowerCase());

      const sellingPrice = getEffectiveProductPrice(p);
      const matchesPrice = sellingPrice >= priceRange[0] && sellingPrice <= priceRange[1];

      let matchesTab = true;
      if (activeTab === 'Featured') matchesTab = !!p.featured;
      else if (activeTab === 'New') matchesTab = !!p.isNew || p.badge === 'New';
      else if (activeTab === 'Best Sellers') matchesTab = !!p.best_seller;

      let matchesExternal = true;
      if (externalFilter === 'Daily Deals' || externalFilter === 'Flash Sale') {
        matchesExternal = getCompareAtProductPrice(p) > sellingPrice || !!p.flash_sale;
      } else if (externalFilter === 'New Arrivals') {
        matchesExternal = !!p.isNew || p.badge === 'New';
      }

      const matchesFeatures =
        !dietaryPrefs ||
        dietaryPrefs.length === 0 ||
        dietaryPrefs.every((pref) => {
          const prefLower = pref.toLowerCase().replace(/[^a-z0-9]/g, '');
          const searchable = `${p.tags?.join(' ') || ''} ${p.name} ${p.short_description || ''} ${p.description || ''} ${p.badge || ''} ${p.warranty || ''}`
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '');
          return searchable.includes(prefLower);
        });

      return (
        matchesSearch &&
        matchesCategory &&
        matchesSubcategory &&
        matchesBrand &&
        matchesPrice &&
        matchesTab &&
        matchesExternal &&
        matchesFeatures
      );
    });
  }, [
    sourceProducts,
    searchQuery,
    selectedCategory,
    selectedSubcategory,
    selectedBrand,
    priceRange,
    activeTab,
    externalFilter,
    dietaryPrefs,
  ]);

  useEffect(() => {
    if (onCountUpdate) {
      onCountUpdate(filteredProducts.length);
    }
  }, [filteredProducts.length, onCountUpdate]);

  const showLoadMore =
    (needsServerQuery && serverPage < serverTotalPages) ||
    (!needsServerQuery && hasMoreProducts);

  const isGridLoading = loading || (needsServerQuery && serverLoading && serverProducts === null);

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8" id="featured-products">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#0F172A] tracking-tight">
            {selectedCategory !== 'All'
              ? `${selectedCategory}${selectedSubcategory !== 'All' ? ` • ${selectedSubcategory}` : ''}${selectedBrand !== 'All' ? ` • ${selectedBrand}` : ''}`
              : selectedBrand !== 'All'
                ? `${selectedBrand} ${language === 'en' ? 'Hardware & Gear' : 'পণ্য সমূহ'}`
                : language === 'en'
                  ? 'Featured Products'
                  : 'ফিচার্ড গ্যাজেট ও হার্ডওয়্যার'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {language === 'en'
              ? 'Top rated laptops, gaming components, and fast networking devices'
              : 'টপ রেটেড ল্যাপটপ, গেমিং পার্টস এবং হাই-স্পিড নেটওয়ার্কিং'}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
          <div className="flex items-center bg-[#F8FAFC] border border-slate-200/80 p-1 rounded-xl text-xs font-semibold relative overflow-x-auto hide-scrollbar max-w-full">
            {['All', 'Featured', 'New', 'Best Sellers'].map((tab) => {
              const isActive = activeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveTab(tab)}
                  className={`relative h-8 px-3 sm:px-3.5 rounded-lg transition-colors cursor-pointer z-10 whitespace-nowrap shrink-0 ${
                    isActive ? 'text-[#2563EB] font-extrabold' : 'text-slate-600 hover:text-[#0F172A]'
                  }`}
                >
                  {isActive && (
                    <motion.div
                      layoutId="productTabActive"
                      className="absolute inset-0 bg-white rounded-lg shadow-xs -z-10"
                      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    />
                  )}
                  <span>{tab}</span>
                </button>
              );
            })}
          </div>

          {onBrowseAll && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onBrowseAll}
              rightIcon={<ArrowRight size={15} />}
              className="text-[#2563EB] hover:text-[#1E3A8A]"
            >
              {t('browse_all_products')}
            </Button>
          )}
        </div>
      </div>

      {(error || serverError) && (
        <div className="mb-4 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3">
          <span>{serverError || error}</span>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw size={12} />}
            onClick={() => (serverError && needsServerQuery ? void fetchServerSlice(1, false) : retrySync())}
          >
            {language === 'en' ? 'Retry' : 'আবার চেষ্টা'}
          </Button>
        </div>
      )}

      {isGridLoading ? (
        <ProductGridSkeleton
          count={10}
          columnsClassName={gridClassName}
          showBuyNow={Boolean(onBuyNow)}
          label={language === 'en' ? 'Loading products...' : 'পণ্য লোড হচ্ছে...'}
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={<PackageOpen size={28} />}
          title={t('no_products_found')}
          description={t('search_criteria_empty')}
        />
      ) : (
        <>
          <div className={gridClassName}>
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onProductClick={onProductClick}
                onQuickView={onQuickView}
                onBuyNow={onBuyNow}
              />
            ))}
          </div>

          {showLoadMore && (
            <div className="mt-8 flex justify-center">
              <Button
                variant="outline"
                size="md"
                disabled={loadingMoreProducts || serverLoading}
                onClick={() => {
                  if (needsServerQuery) {
                    void fetchServerSlice(serverPage + 1, true);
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
    </section>
  );
}
