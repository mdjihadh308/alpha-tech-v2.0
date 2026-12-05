import { useState, useEffect, memo } from 'react';
import { motion } from 'motion/react';
import {
  Timer,
  Flame,
  ShoppingCart,
  Star,
  Heart,
  CheckCircle2,
  XCircle,
  Loader2,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useShop } from '@/context/ShopContext';
import { useStoreData } from '@/context/StoreDataContext';
import { formatCurrency, getCompareAtProductPrice, getEffectiveProductPrice } from '@/utils/currency';
import { FlashDealsConfig, Product } from '@/types';
import SafeImage from '@/components/common/SafeImage';

interface DealsProps {
  onProductClick?: (product: Product) => void;
  onBuyNow?: (product: Product) => void;
}

function computeTimeLeft(flashConfig?: FlashDealsConfig) {
  if (flashConfig?.endTimestamp) {
    const targetMs = new Date(flashConfig.endTimestamp).getTime();
    if (!Number.isNaN(targetMs)) {
      const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      if (diffSec > 0) {
        return {
          hours: Math.floor(diffSec / 3600),
          minutes: Math.floor((diffSec % 3600) / 60),
          seconds: diffSec % 60,
        };
      }
    }
  }
  const hrs = Number(flashConfig?.fallbackHours) || 8;
  return { hours: hrs, minutes: 34, seconds: 22 };
}

const FlashDealsCountdown = memo(function FlashDealsCountdown({
  flashConfig,
  language,
}: {
  flashConfig?: FlashDealsConfig;
  language: 'en' | 'bn';
}) {
  const [timeLeft, setTimeLeft] = useState(() => computeTimeLeft(flashConfig));

  useEffect(() => {
    setTimeLeft(computeTimeLeft(flashConfig));
    const timer = setInterval(() => {
      if (flashConfig?.endTimestamp) {
        const targetMs = new Date(flashConfig.endTimestamp).getTime();
        if (!Number.isNaN(targetMs)) {
          const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
          setTimeLeft({
            hours: Math.floor(diffSec / 3600),
            minutes: Math.floor((diffSec % 3600) / 60),
            seconds: diffSec % 60,
          });
          return;
        }
      }
      setTimeLeft((prev) => {
        if (prev.seconds > 0) return { ...prev, seconds: prev.seconds - 1 };
        if (prev.minutes > 0) return { ...prev, minutes: prev.minutes - 1, seconds: 59 };
        if (prev.hours > 0) return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        return { hours: Number(flashConfig?.fallbackHours) || 8, minutes: 0, seconds: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [flashConfig?.endTimestamp, flashConfig?.fallbackHours]);

  const formatDigits = (n: number) => n.toString().padStart(2, '0');

  return (
    <div className="flex flex-wrap items-center gap-2 self-start md:self-auto bg-slate-900 border border-slate-800 px-3.5 py-2 rounded-2xl shadow-inner max-w-full">
      <Timer size={16} className="text-[#38BDF8] shrink-0" />
      <span className="text-xs font-semibold text-slate-300">
        {language === 'en' ? 'Ends in:' : 'অফারের বাকি:'}
      </span>
      <div className="flex items-center gap-1 font-mono font-black text-white text-sm sm:text-base tabular-nums">
        <span className="bg-slate-800 px-2 py-1 rounded-lg border border-white/10">
          {formatDigits(timeLeft.hours)}h
        </span>
        <span>:</span>
        <span className="bg-slate-800 px-2 py-1 rounded-lg border border-white/10">
          {formatDigits(timeLeft.minutes)}m
        </span>
        <span>:</span>
        <span className="bg-[#2563EB] px-2 py-1 rounded-lg text-white shadow-sm">
          {formatDigits(timeLeft.seconds)}s
        </span>
      </div>
    </div>
  );
});

export default function Deals({ onProductClick, onBuyNow }: DealsProps) {
  const { language, t } = useLanguage();
  const { addToCart, toggleWishlist, isInWishlist } = useShop();
  const { flashDeals, siteConfig } = useStoreData();
  const [addingId, setAddingId] = useState<string | null>(null);

  const flashConfig = siteConfig.flashDealsConfig;

  if (flashConfig?.enabled === false || flashDeals.length === 0) {
    return null;
  }

  const handleAddToCart = async (deal: Product) => {
    if (addingId === deal.id) return;
    setAddingId(deal.id);
    try {
      await addToCart(deal, 1);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10" id="deals">
      <div className="bg-white rounded-3xl p-3.5 sm:p-8 border border-slate-200/80 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-1/4 w-72 h-72 bg-sky-100/60 rounded-full blur-3xl pointer-events-none" />

        {/* Header bar with countdown timer */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 sm:mb-8 pb-5 sm:pb-6 border-b border-slate-100 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-[#1E3A8A] via-[#2563EB] to-[#38BDF8] text-white flex items-center justify-center shadow-lg shadow-[#2563EB]/30 shrink-0">
              <Flame size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-[#2563EB] uppercase tracking-wider">
                  {language === 'en'
                    ? flashConfig?.badgeText || 'Limited Time Hardware Offers'
                    : flashConfig?.badgeText_bn || 'সীমিত সময়ের মেগা অফার'}
                </span>
                {flashConfig?.liveBadge && (
                  <span className="bg-sky-50 text-[#2563EB] text-[10px] font-black px-2 py-0.5 rounded-full border border-[#38BDF8]/40">
                    {flashConfig.liveBadge}
                  </span>
                )}
              </div>
              <h2 className="font-display font-extrabold text-xl sm:text-3xl text-[#0F172A] tracking-tight leading-tight">
                {language === 'en'
                  ? flashConfig?.title || 'Flash Tech Deals'
                  : flashConfig?.title_bn || 'ফ্ল্যাশ টেক ডিলস ও ছাড়'}
              </h2>
            </div>
          </div>

          {/* Isolated Countdown Clock */}
          <FlashDealsCountdown flashConfig={flashConfig} language={language} />
        </div>

        {/* Dynamic Flash Deal Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5 relative z-10">
          {flashDeals.slice(0, 8).map((deal, index) => {
            const sellingPrice = getEffectiveProductPrice(deal);
            const compareAt = getCompareAtProductPrice(deal);
            const hasDiscount = compareAt > sellingPrice && compareAt > 0;
            const discountPercent = hasDiscount
              ? Math.round(((compareAt - sellingPrice) / compareAt) * 100)
              : 0;
            const stockQty = typeof deal.available_qty === 'number'
              ? deal.available_qty
              : typeof deal.stock === 'number'
                ? deal.stock
                : null;
            const isOutOfStock =
              deal.status === 'Out of Stock' ||
              deal.inStock === false ||
              deal.in_stock === false ||
              (stockQty !== null && stockQty <= 0);
            const claimedPct =
              typeof deal.claimedPercent === 'number'
                ? Math.min(95, Math.max(10, deal.claimedPercent))
                : 75;
            const isWishlisted = isInWishlist(deal.id);
            const isAdding = addingId === deal.id;
            const brandLabel = deal.brand?.trim() || deal.category?.trim() || 'Alpha Tech';
            const dealName = language === 'en' ? deal.name : deal.name_bn || deal.name;

            return (
              <motion.article
                key={deal.id}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: '-20px' }}
                transition={{ duration: 0.3, delay: Math.min(index * 0.05, 0.25) }}
                className="h-full min-w-0"
              >
                <div
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest('button, a')) return;
                    onProductClick?.(deal);
                  }}
                  className="h-full bg-white rounded-2xl p-2.5 sm:p-4 flex flex-col justify-between shadow-sm hover:-translate-y-1 hover:shadow-[0_14px_28px_rgba(15,23,42,0.08)] transition-all duration-200 group border border-slate-200/90 hover:border-[#2563EB]/50 relative cursor-pointer overflow-hidden"
                >
                  <div className="flex flex-col min-w-0">
                    {/* Square Image Area */}
                    <div className="relative w-full aspect-square bg-[#F8FAFC] rounded-xl overflow-hidden p-3 sm:p-4 flex items-center justify-center mb-2.5 sm:mb-3 group-hover:bg-sky-50/40 transition-colors">
                      {/* Accurate Discount Badge or Deal Tag */}
                      {hasDiscount && discountPercent > 0 ? (
                        <span className="absolute top-2 left-2 z-10 bg-rose-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-2xs tabular-nums pointer-events-none">
                          -{discountPercent}%
                        </span>
                      ) : deal.badge && deal.badge !== 'Featured' ? (
                        <span className="absolute top-2 left-2 z-10 bg-[#2563EB] text-white text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-2xs pointer-events-none">
                          {deal.badge}
                        </span>
                      ) : null}

                      {/* Top-Right Wishlist Button */}
                      <div className="absolute top-1.5 right-1.5 z-10 flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleWishlist(deal);
                          }}
                          aria-pressed={isWishlisted}
                          aria-label={isWishlisted ? `Remove ${dealName} from wishlist` : `Add ${dealName} to wishlist`}
                          title={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
                          className={`w-8 h-8 flex items-center justify-center rounded-full border transition-all duration-150 cursor-pointer ${
                            isWishlisted
                              ? 'bg-rose-50 border-rose-200 text-rose-600 shadow-xs'
                              : 'bg-white/95 border-slate-200/80 text-slate-500 hover:text-rose-600 hover:border-rose-200 shadow-2xs'
                          }`}
                        >
                          <Heart size={14} fill={isWishlisted ? 'currentColor' : 'none'} aria-hidden="true" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onProductClick?.(deal);
                        }}
                        aria-label={`View ${dealName}`}
                        className="w-full h-full flex items-center justify-center cursor-pointer rounded-lg"
                      >
                        <SafeImage
                          src={deal.image}
                          alt={dealName}
                          width={400}
                          height={400}
                          targetWidth={400}
                          responsiveWidths={[200, 360, 480]}
                          sizes="(max-width: 640px) 45vw, 25vw"
                          className={`w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 ${
                            isOutOfStock ? 'opacity-65 grayscale-[30%]' : ''
                          }`}
                          fallbackClassName="w-full h-full rounded-xl"
                          loading="lazy"
                        />
                      </button>
                    </div>

                    {/* Brand & Rating Row */}
                    <div className="flex items-center justify-between gap-2 mb-1 min-w-0">
                      <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
                        {brandLabel}
                      </span>
                      {Number(deal.reviewsCount || 0) > 0 && Number(deal.rating || 0) > 0 ? (
                        <div className="flex items-center gap-0.5 text-amber-500 text-xs shrink-0 tabular-nums">
                          <Star size={12} fill="currentColor" aria-hidden="true" />
                          <span className="font-bold text-slate-700 text-[11px]">
                            {Number(deal.rating).toFixed(1)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400 shrink-0">
                          No reviews yet
                        </span>
                      )}
                    </div>

                    {/* Product Title */}
                    <h3 className="min-h-[2.35rem] sm:min-h-[2.5rem] mb-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onProductClick?.(deal);
                        }}
                        className="text-left font-bold text-xs sm:text-sm text-[#0F172A] line-clamp-2 leading-snug group-hover:text-[#2563EB] transition-colors cursor-pointer w-full"
                      >
                        {dealName}
                      </button>
                    </h3>

                    {/* Stock Availability + Flash Progress */}
                    <div className="mt-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold tabular-nums">
                        {isOutOfStock ? (
                          <span className="inline-flex items-center gap-1 text-rose-600">
                            <XCircle size={12} className="shrink-0" aria-hidden="true" />
                            <span>{language === 'en' ? 'Out of Stock' : 'স্টক শেষ'}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700">
                            <CheckCircle2 size={12} className="shrink-0" aria-hidden="true" />
                            <span>{language === 'en' ? 'In Stock' : 'স্টকে আছে'}</span>
                          </span>
                        )}
                        <span className="text-slate-400 font-bold shrink-0">
                          {claimedPct}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#2563EB] to-[#38BDF8] rounded-full transition-all duration-700"
                          style={{ width: `${claimedPct}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Pricing & Action Buttons Footer */}
                  <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-col gap-2">
                    <div className="min-h-[2.25rem] flex flex-col justify-center tabular-nums min-w-0">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="font-extrabold text-sm sm:text-base text-[#2563EB] leading-tight">
                          {formatCurrency(sellingPrice)}
                        </span>
                        {hasDiscount && (
                          <span className="text-[11px] text-slate-400 line-through leading-tight">
                            {formatCurrency(compareAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    {onBuyNow && !isOutOfStock ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleAddToCart(deal);
                          }}
                          className="h-9 px-1.5 sm:px-2.5 bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-65 disabled:cursor-not-allowed text-white text-[11px] font-bold rounded-xl transition-all active:scale-[0.98] inline-flex items-center justify-center gap-1 cursor-pointer shadow-2xs whitespace-nowrap min-w-0"
                        >
                          {isAdding ? (
                            <Loader2 size={13} className="shrink-0 animate-spin" aria-hidden="true" />
                          ) : (
                            <ShoppingCart size={13} className="shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">
                            {isAdding ? (language === 'en' ? 'Adding...' : 'যোগ হচ্ছে...') : t('add')}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isAdding}
                          onClick={(e) => {
                            e.stopPropagation();
                            onBuyNow(deal);
                          }}
                          className="h-9 px-1.5 sm:px-2.5 bg-[#2563EB] hover:bg-[#1E3A8A] disabled:opacity-65 text-white text-[11px] font-bold rounded-xl transition-all active:scale-[0.98] inline-flex items-center justify-center cursor-pointer shadow-2xs whitespace-nowrap min-w-0"
                        >
                          <span className="truncate">{language === 'en' ? 'Buy' : 'কিনুন'}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isOutOfStock || isAdding}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAddToCart(deal);
                        }}
                        className="w-full h-9 px-3 bg-[#0F172A] hover:bg-[#2563EB] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl transition-all active:scale-[0.98] inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
                      >
                        {isAdding ? (
                          <Loader2 size={14} className="shrink-0 animate-spin" aria-hidden="true" />
                        ) : (
                          <ShoppingCart size={14} className="shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {isOutOfStock
                            ? language === 'en'
                              ? 'Out of Stock'
                              : 'স্টক শেষ'
                            : isAdding
                              ? language === 'en'
                                ? 'Adding...'
                                : 'যোগ হচ্ছে...'
                              : t('add_to_cart')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
