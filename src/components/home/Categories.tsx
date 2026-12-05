import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, LayoutGrid } from 'lucide-react';
import { Category } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { Button, EmptyState } from '@/components/ui';
import { optimizeImageUrl } from '@/lib/imageUtils';

interface CategoriesProps {
  onCategoryClick?: (name: string) => void;
  selectedCategory?: string;
  categories?: Category[];
}

export default function Categories({
  onCategoryClick,
  selectedCategory,
  categories: propCategories,
}: CategoriesProps) {
  const {
    categories: storeCategories,
    categoriesLoading,
    categoriesError,
    retrySync,
  } = useStoreData();
  const { language, t } = useLanguage();
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const rawList = propCategories !== undefined ? propCategories : storeCategories;
  const activeCategories = rawList.filter((cat) => cat.enabled !== false && Boolean(cat.name));

  const markBroken = (id: string) => {
    setBrokenImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-6" id="categories">
      <div className="flex items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#0F172A] tracking-tight">
            {language === 'en' ? 'Featured Categories' : 'ক্যাটাগরি অনুযায়ী কেনাকাটা'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {language === 'en'
              ? 'Genuine parts, systems, and peripherals with official warranties'
              : 'আসল পার্টস, কম্পিউটার যন্ত্রাংশ ও অফিসিয়াল এক্সেসরিজ'}
          </p>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => onCategoryClick?.('All')}
          rightIcon={<ArrowRight size={15} />}
          className="text-[#2563EB] hover:text-[#1E3A8A]"
        >
          {t('view_all')}
        </Button>
      </div>

      {categoriesLoading && activeCategories.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={`cat-skeleton-${idx}`}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-xs min-h-[156px] sm:min-h-[168px] p-4 sm:p-5 flex flex-col items-center justify-center gap-3 animate-pulse"
            >
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-100" />
              <div className="h-3.5 w-24 rounded bg-slate-100" />
            </div>
          ))}
        </div>
      ) : categoriesError && activeCategories.length === 0 ? (
        <EmptyState
          tone="error"
          title={
            language === 'en'
              ? 'Unable to load categories right now.'
              : 'ক্যাটাগরি লোড করা সম্ভব হয়নি।'
          }
          actionLabel={language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
          onAction={retrySync}
        />
      ) : activeCategories.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid size={26} />}
          title={
            language === 'en'
              ? 'No active categories available.'
              : 'বর্তমানে কোনো সক্রিয় ক্যাটাগরি নেই।'
          }
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4">
          {activeCategories.map((cat, index) => {
            const isSelected = selectedCategory === cat.name;
            const hasValidImage = Boolean(cat.image && cat.image.trim()) && !brokenImages[cat.id];
            const displayName = language === 'en' ? cat.name : cat.name_bn || cat.name;

            return (
              <motion.div
                key={cat.id || `cat-${index}`}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-20px' }}
                transition={{ duration: 0.25, delay: Math.min(index * 0.03, 0.25) }}
              >
                <button
                  type="button"
                  onClick={() => onCategoryClick?.(cat.name)}
                  aria-pressed={isSelected}
                  className={`group w-full h-full min-h-[156px] sm:min-h-[168px] bg-white rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center gap-3 border transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.98] cursor-pointer ${
                    isSelected
                      ? 'border-[#2563EB] ring-2 ring-[#2563EB]/25 shadow-md'
                      : 'border-slate-200/80 shadow-xs hover:border-[#2563EB]/40'
                  }`}
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-20 flex items-center justify-center shrink-0">
                    {hasValidImage ? (
                      <img
                        src={optimizeImageUrl(cat.image, 160)}
                        alt={displayName}
                        width={80}
                        height={80}
                        decoding="async"
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => markBroken(cat.id)}
                      />
                    ) : (
                      <div className="w-full h-full rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-[#2563EB]/70 group-hover:bg-sky-50 group-hover:text-[#2563EB] transition-colors">
                        <LayoutGrid size={28} strokeWidth={1.75} />
                      </div>
                    )}
                  </div>

                  <h3
                    className={`font-display font-semibold text-xs sm:text-sm leading-snug line-clamp-2 transition-colors ${
                      isSelected ? 'text-[#2563EB]' : 'text-[#0F172A] group-hover:text-[#2563EB]'
                    }`}
                  >
                    {displayName}
                  </h3>
                </button>
              </motion.div>
            );
          })}
        </div>
      )}
    </section>
  );
}
