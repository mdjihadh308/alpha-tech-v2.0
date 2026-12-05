import React, { useMemo } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { formatCurrency } from '@/utils/currency';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { Button, FormCheckbox } from '@/components/ui';

interface FilterSidebarProps {
  categories: any[];
  selectedCategory: string;
  selectedSubcategory?: string;
  onCategoryChange: (cat: string) => void;
  onSubcategoryChange?: (sub: string) => void;
  selectedBrand: string;
  onBrandChange: (brand: string) => void;
  priceRange: [number, number];
  onPriceChange: (range: [number, number]) => void;
  dietaryPrefs: string[];
  onDietaryChange: (prefs: string[]) => void;
}

export default function FilterSidebar({
  categories,
  selectedCategory,
  selectedSubcategory = 'All',
  onCategoryChange,
  onSubcategoryChange,
  selectedBrand,
  onBrandChange,
  priceRange,
  onPriceChange,
  dietaryPrefs,
  onDietaryChange,
}: FilterSidebarProps) {
  const { language, t } = useLanguage();
  const { categories: storeCategories, brands, products, siteConfig } = useStoreData();

  const categoriesToUse = categories && categories.length > 0 ? categories : storeCategories;
  const activeCategoryObj = categoriesToUse.find(
    (c) => c.name?.toLowerCase() === selectedCategory.toLowerCase()
  );

  const activeSubcategoryObj = useMemo(() => {
    if (!activeCategoryObj?.subcategoryItems || selectedSubcategory === 'All') return null;
    return activeCategoryObj.subcategoryItems.find(
      (s: any) => s.name?.toLowerCase() === selectedSubcategory.toLowerCase()
    );
  }, [activeCategoryObj, selectedSubcategory]);

  const brandOptions = useMemo(() => {
    const seen = new Map<string, string>();
    const subLinkedBrands = (activeSubcategoryObj?.brands || [])
      .filter((b: any) => b.enabled !== false)
      .sort((a: any, b: any) => Number(a.order ?? 99) - Number(b.order ?? 99));

    if (selectedSubcategory !== 'All' && subLinkedBrands.length > 0) {
      subLinkedBrands.forEach((b: any) => {
        if (b.name && !seen.has(b.name.toLowerCase())) {
          seen.set(b.name.toLowerCase(), b.name);
        }
      });
      products.forEach((p) => {
        const matchesCat =
          selectedCategory === 'All' ||
          p.category?.toLowerCase() === selectedCategory.toLowerCase();
        const matchesSub =
          p.subcategory?.toLowerCase() === selectedSubcategory.toLowerCase();
        if (matchesCat && matchesSub && p.brand && !seen.has(p.brand.toLowerCase())) {
          seen.set(p.brand.toLowerCase(), p.brand);
        }
      });
    } else {
      brands.forEach((b) => {
        if (b.enabled !== false && b.name && !seen.has(b.name.toLowerCase())) {
          seen.set(b.name.toLowerCase(), b.name);
        }
      });
      products.forEach((p) => {
        if (p.brand && !seen.has(p.brand.toLowerCase())) {
          seen.set(p.brand.toLowerCase(), p.brand);
        }
      });
    }

    if (selectedBrand !== 'All' && !seen.has(selectedBrand.toLowerCase())) {
      seen.set(selectedBrand.toLowerCase(), selectedBrand);
    }

    return ['All', ...Array.from(seen.values())];
  }, [activeSubcategoryObj, brands, products, selectedCategory, selectedSubcategory, selectedBrand]);

  const featureOptions =
    siteConfig.filterFeatures && siteConfig.filterFeatures.length > 0
      ? siteConfig.filterFeatures
      : ['Official Warranty', 'RGB Lighting', 'Wi-Fi 6', 'Fast Charging', 'Wireless', 'Noise Cancelling', 'Gaming Grade'];

  const toggleFeature = (pref: string) => {
    if (dietaryPrefs.includes(pref)) {
      onDietaryChange(dietaryPrefs.filter((p) => p !== pref));
    } else {
      onDietaryChange([...dietaryPrefs, pref]);
    }
  };

  return (
    <aside className={`w-full lg:w-72 flex flex-col gap-5 shrink-0 ${language === 'bn' ? 'font-bn' : ''}`}>
      {/* Header */}
      <div className="flex items-center justify-between px-1">
        <h3 className="text-lg font-black text-[#0F172A] flex items-center gap-2">
          <SlidersHorizontal size={18} className="text-[#2563EB]" />
          <span>{language === 'en' ? 'Hardware Filters' : 'হার্ডওয়্যার ফিল্টার'}</span>
        </h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            onCategoryChange('All');
            onSubcategoryChange?.('All');
            onBrandChange('All');
            onPriceChange([0, 200000]);
            onDietaryChange([]);
          }}
          className="text-xs text-slate-500 hover:text-[#2563EB]"
        >
          {t('reset_all')}
        </Button>
      </div>

      {/* Categories */}
      <section className="card-surface p-5">
        <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-3 border-b border-slate-100 pb-2">
          {language === 'en' ? 'Category' : 'ক্যাটাগরি'}
        </h4>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onCategoryChange('All')}
            className={`w-full text-left px-3 h-9 rounded-xl text-xs font-semibold transition-all flex items-center justify-between cursor-pointer ${
              selectedCategory === 'All'
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'text-slate-700 hover:bg-[#F8FAFC]'
            }`}
          >
            <span>{language === 'en' ? 'All Departments' : 'সকল বিভাগ'}</span>
            <span className="text-[10px] opacity-80 tabular-nums">{products.length}</span>
          </button>
          {categoriesToUse.map((cat, index) => {
            const isAct = selectedCategory === cat.name;
            const liveCount = products.filter(
              (p) => p.category?.toLowerCase() === cat.name?.toLowerCase()
            ).length;
            const displayCount = liveCount > 0 ? liveCount : cat.itemCount || 0;
            return (
              <button
                key={cat.id || `filter-cat-${index}`}
                type="button"
                onClick={() => onCategoryChange(cat.name)}
                className={`w-full text-left px-3 h-9 rounded-xl text-xs font-semibold transition-all flex items-center justify-between cursor-pointer ${
                  isAct ? 'bg-[#2563EB] text-white shadow-xs' : 'text-slate-700 hover:bg-[#F8FAFC]'
                }`}
              >
                <span className="truncate">{language === 'en' ? cat.name : cat.name_bn || cat.name}</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-lg tabular-nums shrink-0 ${
                    isAct ? 'bg-white/20 text-white' : 'bg-[#F8FAFC] text-slate-500'
                  }`}
                >
                  {displayCount}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Subcategories */}
      {onSubcategoryChange &&
        activeCategoryObj?.subcategories &&
        activeCategoryObj.subcategories.length > 0 && (
          <section className="card-surface p-5">
            <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-3 border-b border-slate-100 pb-2">
              {language === 'en' ? 'Subcategory' : 'সাব-ক্যাটাগরি'}
            </h4>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onSubcategoryChange('All')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                  selectedSubcategory === 'All'
                    ? 'bg-[#0F172A] text-white border-[#0F172A]'
                    : 'bg-[#F8FAFC] text-slate-600 border-slate-200 hover:border-[#2563EB]'
                }`}
              >
                {t('all')}
              </button>
              {activeCategoryObj.subcategories.map((sub: string) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => onSubcategoryChange(sub)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                    selectedSubcategory.toLowerCase() === sub.toLowerCase()
                      ? 'bg-[#2563EB] text-white border-[#2563EB]'
                      : 'bg-[#F8FAFC] text-slate-600 border-slate-200 hover:border-[#2563EB]'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </section>
        )}

      {/* Brands */}
      <section className="card-surface p-5">
        <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-3 border-b border-slate-100 pb-2">
          {language === 'en' ? 'Brand' : 'ব্র্যান্ড'}
        </h4>
        <div className="flex flex-wrap gap-1.5">
          {brandOptions.map((brand) => (
            <button
              key={brand}
              type="button"
              onClick={() => onBrandChange(brand)}
              className={`h-8 px-3 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                selectedBrand.toLowerCase() === brand.toLowerCase()
                  ? 'bg-[#0F172A] text-white border-[#0F172A] shadow-xs'
                  : 'bg-[#F8FAFC] text-slate-600 border-slate-200 hover:border-[#2563EB] active:bg-slate-100'
              }`}
            >
              {brand === 'All' ? t('all') : brand}
            </button>
          ))}
        </div>
      </section>

      {/* Price Range */}
      <section className="card-surface p-5">
        <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-4 border-b border-slate-100 pb-2">
          {language === 'en' ? 'Price Range (BDT)' : 'মূল্য পরিসীমা'}
        </h4>
        <div className="px-1">
          <input
            type="range"
            aria-label={language === 'en' ? 'Maximum price' : 'সর্বোচ্চ মূল্য'}
            min="0"
            max="200000"
            step="1000"
            value={priceRange[1]}
            onChange={(e) => onPriceChange([0, parseInt(e.target.value, 10)])}
            className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#2563EB]"
          />
          <div className="flex justify-between items-center mt-3 text-xs tabular-nums">
            <span className="text-slate-500">৳0</span>
            <span className="font-extrabold text-[#1E3A8A] bg-sky-50 border border-[#38BDF8]/30 px-2.5 py-1 rounded-lg">
              {formatCurrency(priceRange[1])}
            </span>
          </div>
        </div>
      </section>

      {/* Hardware Features */}
      <section className="card-surface p-5">
        <h4 className="text-[11px] font-black text-slate-400 uppercase tracking-widest mb-3 border-b border-slate-100 pb-2">
          {language === 'en' ? 'Features & Spec' : 'ফিচার্স ও স্পেক্স'}
        </h4>
        <div className="space-y-1">
          {featureOptions.map((feat) => (
            <FormCheckbox
              key={feat}
              label={<span className="text-xs font-medium text-slate-700">{feat}</span>}
              checked={dietaryPrefs.includes(feat)}
              onChange={() => toggleFeature(feat)}
            />
          ))}
        </div>
      </section>
    </aside>
  );
}
