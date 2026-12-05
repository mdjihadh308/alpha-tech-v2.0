import { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, LayoutGrid } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { Button, EmptyState } from '@/components/ui';

interface AllCategoriesProps {
  onCategoryClick: (name: string) => void;
  onBack: () => void;
}

export default function AllCategories({ onCategoryClick, onBack }: AllCategoriesProps) {
  const {
    categories,
    products,
    categoriesLoading,
    categoriesError,
    retrySync,
  } = useStoreData();
  const { language, t } = useLanguage();
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const activeCategories = categories.filter((cat) => cat.enabled !== false && Boolean(cat.name));

  const markBroken = (id: string) => {
    setBrokenImages((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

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

      <div className="mb-8">
        <h2 className="text-2xl md:text-4xl font-extrabold text-[#0F172A] tracking-tight">
          {language === 'en' ? 'All Hardware Categories' : 'সকল হার্ডওয়্যার ক্যাটাগরি'}
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          {language === 'en'
            ? 'Browse computers, laptops, parts, accessories and networking devices'
            : 'কম্পিউটার, ল্যাপটপ, পার্টস ও নেটওয়ার্কিং ডিভাইস বেছে নিন'}
        </p>
      </div>

      {categoriesLoading && activeCategories.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={`all-cat-skel-${idx}`}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-xs min-h-[176px] p-5 flex flex-col items-center justify-center gap-3 animate-pulse"
            >
              <div className="w-20 h-20 rounded-xl bg-slate-100" />
              <div className="h-4 w-28 rounded bg-slate-100" />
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
          icon={<LayoutGrid size={28} />}
          title={
            language === 'en'
              ? 'No active categories available.'
              : 'বর্তমানে কোনো সক্রিয় ক্যাটাগরি নেই।'
          }
        />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-5">
          {activeCategories.map((category, index) => {
            const hasValidImage =
              Boolean(category.image && category.image.trim()) && !brokenImages[category.id];
            const displayName =
              language === 'en' ? category.name : category.name_bn || category.name;
            const liveCount = products.filter(
              (p) => p.category?.toLowerCase() === category.name?.toLowerCase()
            ).length;
            const displayCount = liveCount > 0 ? liveCount : category.itemCount || 0;

            return (
              <motion.button
                type="button"
                key={category.id || `all-cat-${index}`}
                whileHover={{ y: -3 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => onCategoryClick(category.name)}
                className="group cursor-pointer bg-white rounded-2xl border border-slate-200/80 hover:border-[#2563EB]/40 p-4 sm:p-5 shadow-xs hover:shadow-md transition-all flex flex-col items-center justify-center text-center gap-3 min-h-[176px]"
              >
                <div className="w-20 h-20 shrink-0 flex items-center justify-center">
                  {hasValidImage ? (
                    <img
                      src={category.image}
                      loading="lazy"
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                      alt={displayName}
                      referrerPolicy="no-referrer"
                      onError={() => markBroken(category.id)}
                    />
                  ) : (
                    <div className="w-full h-full rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-[#2563EB]/70 group-hover:bg-sky-50 group-hover:text-[#2563EB] transition-colors">
                      <LayoutGrid size={32} strokeWidth={1.75} />
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <h4 className="font-display font-semibold text-sm text-[#0F172A] group-hover:text-[#2563EB] leading-snug line-clamp-2 transition-colors">
                    {displayName}
                  </h4>
                  <p className="text-[11px] font-medium text-slate-400 tabular-nums">
                    {displayCount} {language === 'en' ? 'Products' : 'পণ্য'}
                  </p>
                </div>
              </motion.button>
            );
          })}
        </div>
      )}
    </div>
  );
}
