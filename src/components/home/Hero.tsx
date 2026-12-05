import { useState, useEffect, useCallback, useMemo, useRef, type MouseEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { HeroSlide } from '@/types';
import { Button, EmptyState } from '@/components/ui';
import SafeImage from '@/components/common/SafeImage';
import { appendVersionQuery, getBannerWebpCompanion } from '@/lib/imageUtils';

interface HeroProps {
  onShopClick?: () => void;
  onCategoryClick?: (categoryName: string) => void;
  onNavigateUrl?: (url: string, banner: HeroSlide) => void;
}

function getSafeImageSrc(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.includes('..') || /^(javascript|data|vbscript):/i.test(trimmed)) {
    return '';
  }
  if (/^(https?:\/\/|\/)/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function getSafeDestinationHref(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('//') || /[\r\n\0]/.test(trimmed)) {
    return null;
  }
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    return null;
  }
  if (/^#[a-zA-Z0-9_-]{1,100}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^\/(?!\/)/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function isExternalHttpUrl(href: string): boolean {
  if (!/^https?:\/\//i.test(href)) return false;
  if (typeof window === 'undefined') return true;
  try {
    return new URL(href).origin !== window.location.origin;
  } catch {
    return true;
  }
}

export default function Hero({ onShopClick, onCategoryClick, onNavigateUrl }: HeroProps) {
  const { language } = useLanguage();
  const { heroSlides, categories, bannersLoading, bannersError, retrySync } = useStoreData();

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      setPrefersReducedMotion(mq.matches);
      const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
      mq.addEventListener('change', listener);
      return () => mq.removeEventListener('change', listener);
    }
  }, []);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((cat) => {
      if (cat.id && cat.name) map.set(cat.id, cat.name);
      if (cat.slug && cat.name) map.set(cat.slug, cat.name);
    });
    return map;
  }, [categories]);

  const { mainSlides, sideTopBanner, sideBottomBanner } = useMemo(() => {
    const active = (heroSlides || []).filter((s) => s.enabled !== false);
    const sortByOrder = (a: HeroSlide, b: HeroSlide) => Number(a.order ?? 0) - Number(b.order ?? 0);

    const mains = active.filter((s) => (s.position || 'main_slider') === 'main_slider').sort(sortByOrder);
    const sideTops = active.filter((s) => s.position === 'side_top').sort(sortByOrder);
    const sideBottoms = active.filter((s) => s.position === 'side_bottom').sort(sortByOrder);

    return {
      mainSlides: mains,
      sideTopBanner: sideTops[0] || null,
      sideBottomBanner: sideBottoms[0] || null,
    };
  }, [heroSlides]);

  useEffect(() => {
    if (activeIndex >= mainSlides.length) {
      setActiveIndex(0);
    }
  }, [mainSlides.length, activeIndex]);

  useEffect(() => {
    if (mainSlides.length <= 1 || isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % mainSlides.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [mainSlides.length, isPaused, prefersReducedMotion]);

  const goPrev = useCallback(() => {
    if (mainSlides.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + mainSlides.length) % mainSlides.length);
  }, [mainSlides.length]);

  const goNext = useCallback(() => {
    if (mainSlides.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % mainSlides.length);
  }, [mainSlides.length]);

  const resolveCategoryName = useCallback(
    (categoryId?: string | null) => {
      if (!categoryId) return null;
      return categoryNameById.get(categoryId) || categoryId;
    },
    [categoryNameById]
  );

  const handleBannerAnchorClick = useCallback(
    (e: MouseEvent<HTMLAnchorElement>, banner: HeroSlide, href: string) => {
      if (banner.openInNewTab) {
        return; // Browser handles target="_blank" rel="noopener noreferrer"
      }
      if (!isExternalHttpUrl(href) && onNavigateUrl) {
        e.preventDefault();
        onNavigateUrl(href, banner);
      }
    },
    [onNavigateUrl]
  );

  const handleFallbackBannerClick = useCallback(
    (banner: HeroSlide) => {
      const catName = resolveCategoryName(banner.categoryId);
      if (catName && onCategoryClick) {
        onCategoryClick(catName);
        return;
      }
      if (onShopClick) {
        onShopClick();
        return;
      }
      const el = document.getElementById('featured-products');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [onCategoryClick, onShopClick, resolveCategoryName]
  );

  const renderBannerContent = (banner: HeroSlide, variant: 'main' | 'side', slideIndex = 0) => {
    const title = language === 'bn' ? banner.title_bn || banner.title : banner.title;
    const subtitle = language === 'bn' ? banner.subtitle_bn || banner.subtitle : banner.subtitle;
    const badgeText = language === 'bn' ? banner.badgeText_bn || banner.badgeText : banner.badgeText;
    const discountText =
      language === 'bn' ? banner.discountText_bn || banner.discountText : banner.discountText;
    const ctaText =
      language === 'bn'
        ? banner.buttonText_bn || banner.buttonText || 'আরও দেখুন'
        : banner.buttonText || 'Shop Now';
    const rawImgSrc = getSafeImageSrc(banner.image || banner.image_url);
    const imgSrc = appendVersionQuery(rawImgSrc, banner.updatedAt || banner.createdAt);
    const webpSrc = getBannerWebpCompanion(imgSrc);
    const isLcpSlide = variant === 'main' && slideIndex === 0;
    const isAboveFold = isLcpSlide || variant === 'side';
    const hasDestination = Boolean(getSafeDestinationHref(banner.destinationUrl || banner.destination_url));

    const safeImageEl = (
      <SafeImage
        src={imgSrc}
        alt={title || 'Alpha Tech promotional banner'}
        width={variant === 'main' ? 1200 : 640}
        height={variant === 'main' ? 600 : 360}
        targetWidth={variant === 'main' ? 1200 : 640}
        responsiveWidths={variant === 'main' ? [480, 768, 1024, 1280] : [360, 640]}
        sizes={
          variant === 'main'
            ? '(max-width: 1024px) 100vw, 66vw'
            : '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw'
        }
        className="w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03] select-none"
        fallbackClassName="w-full h-full bg-gradient-to-br from-[#0F172A] to-[#1E3A8A] flex items-center justify-center text-white/40"
        fallbackIconSize={variant === 'main' ? 48 : 32}
        loading={isAboveFold ? 'eager' : 'lazy'}
        decoding={isLcpSlide ? 'sync' : 'async'}
        fetchPriority={isLcpSlide ? 'high' : 'auto'}
      />
    );

    return (
      <>
        {webpSrc ? (
          <picture className="block w-full h-full">
            <source srcSet={webpSrc} type="image/webp" />
            {safeImageEl}
          </picture>
        ) : (
          safeImageEl
        )}

        {/* Subtle directional scrim for legible copy while preserving banner artwork */}
        <div
          className={`absolute inset-0 pointer-events-none ${
            variant === 'main'
              ? 'bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/25 to-transparent'
              : 'bg-gradient-to-t from-[#0F172A]/85 via-[#0F172A]/30 to-transparent'
          }`}
        />

        {/* Top badges */}
        {(badgeText || discountText) && (
          <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-4 sm:right-4 flex items-start justify-between gap-2 pointer-events-none z-10">
            {badgeText ? (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#0F172A]/80 backdrop-blur-md border border-white/15 text-[#38BDF8] text-[10px] sm:text-xs font-bold tracking-wide max-w-[70%] truncate">
                {badgeText}
              </span>
            ) : (
              <span />
            )}
            {discountText && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-[10px] sm:text-xs font-extrabold shadow-md shrink-0">
                {discountText}
              </span>
            )}
          </div>
        )}

        {/* Bottom Caption */}
        <div
          className={`absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 ${
            variant === 'main'
              ? 'p-4 sm:p-6 pb-10 sm:pb-11'
              : 'p-3.5 sm:p-4'
          }`}
        >
          <div className="min-w-0 flex-1 text-left">
            {title && (
              <h2
                className={`font-display font-extrabold text-white tracking-tight leading-snug drop-shadow-sm line-clamp-2 ${
                  variant === 'main'
                    ? 'text-lg sm:text-2xl lg:text-3xl'
                    : 'text-sm sm:text-base lg:text-lg'
                } ${language === 'bn' ? 'font-bn' : ''}`}
              >
                {title}
              </h2>
            )}
            {subtitle && variant === 'main' && (
              <p
                className={`mt-1 text-xs sm:text-sm text-slate-200/95 font-medium line-clamp-2 max-w-xl ${
                  language === 'bn' ? 'font-bn' : ''
                }`}
              >
                {subtitle}
              </p>
            )}
            {subtitle && variant === 'side' && (
              <p
                className={`mt-0.5 text-[11px] sm:text-xs text-slate-200/90 font-medium line-clamp-1 ${
                  language === 'bn' ? 'font-bn' : ''
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>

          {ctaText && (
            <span
              className={`inline-flex items-center gap-1.5 shrink-0 rounded-lg font-bold transition-colors ${
                variant === 'main'
                  ? 'bg-[#2563EB] group-hover:bg-[#1D4ED8] text-white text-xs sm:text-sm px-3.5 py-2 shadow-md'
                  : 'bg-white/95 group-hover:bg-[#38BDF8] text-[#0F172A] text-[11px] sm:text-xs px-2.5 py-1.5 shadow-sm'
              }`}
            >
              <span>{ctaText}</span>
              {banner.openInNewTab && hasDestination ? (
                <ExternalLink size={variant === 'main' ? 14 : 12} className="shrink-0" />
              ) : (
                <ArrowRight
                  size={variant === 'main' ? 15 : 13}
                  className="shrink-0 transition-transform group-hover:translate-x-0.5"
                />
              )}
            </span>
          )}
        </div>
      </>
    );
  };

  const renderClickableBanner = (banner: HeroSlide, variant: 'main' | 'side', extraClassName = '', slideIndex = 0) => {
    const safeHref = getSafeDestinationHref(banner.destinationUrl || banner.destination_url);
    const title = (language === 'bn' ? banner.title_bn || banner.title : banner.title) || 'Promotional Banner';
    const baseClass = `group relative block w-full h-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 ${extraClassName}`;

    if (safeHref) {
      return (
        <a
          href={safeHref}
          target={banner.openInNewTab ? '_blank' : undefined}
          rel={banner.openInNewTab ? 'noopener noreferrer' : undefined}
          aria-label={title}
          onClick={(e) => handleBannerAnchorClick(e, banner, safeHref)}
          className={baseClass}
          data-banner-id={banner.id}
          data-banner-position={banner.position || 'main_slider'}
        >
          {renderBannerContent(banner, variant, slideIndex)}
        </a>
      );
    }

    return (
      <button
        type="button"
        aria-label={title}
        onClick={() => handleFallbackBannerClick(banner)}
        className={`${baseClass} text-left cursor-pointer`}
        data-banner-id={banner.id}
        data-banner-position={banner.position || 'main_slider'}
      >
        {renderBannerContent(banner, variant, slideIndex)}
      </button>
    );
  };

  // 1. Loading State
  if (bannersLoading && heroSlides.length === 0) {
    return (
      <section
        aria-label="Promotional banners loading"
        className="w-full bg-[#F8FAFC] border-b border-slate-200/70 py-4 sm:py-6"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 h-[220px] sm:h-[340px] lg:h-[430px] rounded-2xl bg-slate-200 animate-pulse" />
            <div className="lg:col-span-4 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-col gap-4 lg:h-[430px]">
              <div className="h-[170px] sm:h-[190px] lg:flex-1 rounded-2xl bg-slate-200 animate-pulse" />
              <div className="h-[170px] sm:h-[190px] lg:flex-1 rounded-2xl bg-slate-200 animate-pulse" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  // 2. Error State (when backend fetch failed and no banners loaded)
  if (bannersError && heroSlides.length === 0) {
    return (
      <section
        aria-label="Promotional banners error"
        className="w-full bg-[#F8FAFC] border-b border-slate-200/70 py-6"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl bg-white border border-red-200 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <AlertCircle size={20} />
              </div>
              <div>
                <h2 className="font-display font-bold text-[#0F172A] text-base sm:text-lg">
                  {language === 'en' ? 'Unable to Load Promotional Banners' : 'প্রমোশনাল ব্যানার লোড করা যায়নি'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{bannersError}</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="md"
              leftIcon={<RefreshCw size={15} />}
              onClick={retrySync}
            >
              {language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
            </Button>
          </div>
        </div>
      </section>
    );
  }

  // 3. Empty State (no active banners configured in DB — no silent mock fallback)
  const hasSideBanners = Boolean(sideTopBanner || sideBottomBanner);
  const effectiveMainSlides = mainSlides;

  if (effectiveMainSlides.length === 0 && !hasSideBanners) {
    return (
      <section
        aria-label="Promotional banners"
        className="w-full bg-[#F8FAFC] border-b border-slate-200/70 py-6"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <EmptyState
            title={language === 'en' ? 'No Active Banners Configured' : 'কোনো সক্রিয় ব্যানার পাওয়া যায়নি'}
            description={
              language === 'en'
                ? 'Active promotional slider and side banners configured in Admin Panel will appear here.'
                : 'অ্যাডমিন প্যানেল থেকে সক্রিয় ব্যানার যোগ করলে এখানে প্রদর্শিত হবে।'
            }
            actionLabel={language === 'en' ? 'Browse Products' : 'সব পণ্য দেখুন'}
            onAction={onShopClick}
          />
        </div>
      </section>
    );
  }

  const sideBannersList = [sideTopBanner, sideBottomBanner].filter(Boolean) as HeroSlide[];

  return (
    <section
      aria-label="Promotional Banners"
      className="w-full bg-[#F8FAFC] border-b border-slate-200/70 py-4 sm:py-6"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Left: Main Promotional Image Slider */}
          {effectiveMainSlides.length > 0 && (
            <div className={`${hasSideBanners ? 'lg:col-span-8' : 'lg:col-span-12'} min-w-0`}>
              <div
                className="relative w-full h-[220px] sm:h-[340px] md:h-[380px] lg:h-[430px] xl:h-[456px] rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/80 shadow-sm group"
                onTouchStart={(e) => {
                  touchStartXRef.current = e.touches[0]?.clientX ?? null;
                }}
                onTouchEnd={(e) => {
                  if (effectiveMainSlides.length <= 1 || touchStartXRef.current === null) return;
                  const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
                  const deltaX = endX - touchStartXRef.current;
                  touchStartXRef.current = null;
                  if (Math.abs(deltaX) > 45) {
                    if (deltaX < 0) goNext();
                    else goPrev();
                  }
                }}
              >
                {/* Smooth Sliding Track */}
                <div
                  className={`flex h-full w-full ${
                    prefersReducedMotion ? '' : 'transition-transform duration-500 ease-out'
                  }`}
                  style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
                >
                  {effectiveMainSlides.map((slide, slideIdx) => (
                    <div key={slide.id} className="w-full h-full shrink-0 relative">
                      {renderClickableBanner(slide, 'main', '', slideIdx)}
                    </div>
                  ))}
                </div>

                {/* Slider Prev / Next Arrows */}
                {effectiveMainSlides.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        goPrev();
                      }}
                      aria-label="Previous banner slide"
                      className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#0F172A]/70 hover:bg-[#2563EB] text-white border border-white/20 backdrop-blur-sm shadow-md flex items-center justify-center transition-all cursor-pointer opacity-90 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100"
                    >
                      <ChevronLeft size={20} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        goNext();
                      }}
                      aria-label="Next banner slide"
                      className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-[#0F172A]/70 hover:bg-[#2563EB] text-white border border-white/20 backdrop-blur-sm shadow-md flex items-center justify-center transition-all cursor-pointer opacity-90 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100"
                    >
                      <ChevronRight size={20} />
                    </button>
                  </>
                )}

                {/* Pagination Dots */}
                {effectiveMainSlides.length > 1 && (
                  <div
                    role="tablist"
                    aria-label="Banner slide pagination"
                    className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#0F172A]/60 backdrop-blur-md border border-white/15"
                  >
                    {effectiveMainSlides.map((slide, idx) => (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={idx === activeIndex}
                        aria-label={`Go to banner slide ${idx + 1}`}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setActiveIndex(idx);
                        }}
                        className={`h-2 rounded-full transition-all cursor-pointer ${
                          idx === activeIndex
                            ? 'w-6 bg-[#38BDF8]'
                            : 'w-2 bg-white/55 hover:bg-white/85'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Right: Two Stacked Smaller Promotional Banners (Side Top & Side Bottom) */}
          {hasSideBanners && (
            <div
              className={`${
                effectiveMainSlides.length > 0 ? 'lg:col-span-4' : 'lg:col-span-12'
              } min-w-0 grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-col gap-4 lg:h-[430px] xl:h-[456px]`}
            >
              {sideBannersList.map((sideBanner) => (
                <div
                  key={sideBanner.id}
                  className="relative w-full aspect-[16/9] sm:aspect-auto sm:h-[190px] md:h-[210px] lg:h-auto lg:flex-1 lg:min-h-0 rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/80 shadow-sm"
                >
                  {renderClickableBanner(sideBanner, 'side')}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
