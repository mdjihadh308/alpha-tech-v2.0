import { Heart, Eye, Star, ShoppingCart, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { motion } from 'motion/react';
import { MouseEvent, useState, memo } from 'react';
import { Product } from '@/types';
import { useShop } from '@/context/ShopContext';
import { useLanguage } from '@/context/LanguageContext';
import { formatCurrency, getCompareAtProductPrice, getEffectiveProductPrice } from '@/utils/currency';
import SafeImage from '@/components/common/SafeImage';

interface ProductCardProps {
  product: Product;
  onQuickView?: (product: Product) => void;
  onProductClick?: (product: Product) => void;
  onBuyNow?: (product: Product) => void;
  key?: string | number;
}

const ProductCard = memo(function ProductCard({
  product,
  onProductClick,
  onQuickView,
  onBuyNow,
}: ProductCardProps) {
  const { language, t } = useLanguage();
  const { toggleWishlist, isInWishlist, addToCart } = useShop();
  const [isAdding, setIsAdding] = useState(false);

  const isWishlisted = isInWishlist(product.id);

  const effectivePrice = getEffectiveProductPrice(product);
  const compareAtPrice = getCompareAtProductPrice(product);
  const hasDiscount = compareAtPrice > effectivePrice && compareAtPrice > 0;
  const discountPercent = hasDiscount
    ? Math.round(((compareAtPrice - effectivePrice) / compareAtPrice) * 100)
    : 0;

  const stockQty = typeof product.available_qty === 'number'
    ? product.available_qty
    : typeof product.stock === 'number'
      ? product.stock
      : null;
  const isOutOfStock =
    product.status === 'Out of Stock' ||
    product.inStock === false ||
    product.in_stock === false ||
    (stockQty !== null && stockQty <= 0);

  const isNew = Boolean(product.isNew || product.badge === 'New');
  const displayTag =
    hasDiscount && discountPercent > 0
      ? `-${discountPercent}%`
      : isNew
        ? language === 'bn'
          ? 'নতুন'
          : 'New'
        : product.badge && product.badge !== 'Featured'
          ? product.badge
          : null;

  const brandLabel = product.brand?.trim() || product.category?.trim() || 'Alpha Tech';
  const productName = language === 'en' ? product.name : product.name_bn || product.name;

  const handleOpenDetails = () => {
    onProductClick?.(product);
  };

  const handleCardClick = (e: MouseEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    handleOpenDetails();
  };

  const handleWishlistClick = (e: MouseEvent) => {
    e.stopPropagation();
    toggleWishlist(product);
  };

  const handleAddToCartClick = async (e: MouseEvent) => {
    e.stopPropagation();
    if (isOutOfStock || isAdding) return;
    setIsAdding(true);
    try {
      await addToCart(product, 1);
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <motion.article
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-20px' }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="h-full min-w-0"
    >
      <div
        onClick={handleCardClick}
        className="h-full bg-white rounded-2xl border border-slate-200/80 p-2.5 sm:p-3.5 flex flex-col justify-between shadow-xs hover:-translate-y-1 hover:shadow-[0_14px_28px_rgba(15,23,42,0.08)] hover:border-[#2563EB]/50 transition-all duration-200 ease-out group cursor-pointer relative overflow-hidden"
      >
        <div className="flex flex-col min-w-0">
          {/* Square Image Container */}
          <div className="relative w-full aspect-square bg-[#F8FAFC] rounded-xl overflow-hidden flex items-center justify-center p-3 sm:p-4 mb-2.5 sm:mb-3 group-hover:bg-sky-50/40 transition-colors">
            {/* Single Clean Top-Left Tag (Discount or New/Badge, never generic Featured spam) */}
            {displayTag && (
              <span
                className={`absolute top-2 left-2 z-10 text-[10px] font-extrabold px-2 py-0.5 rounded-md shadow-2xs tabular-nums pointer-events-none ${
                  hasDiscount && discountPercent > 0
                    ? 'bg-rose-600 text-white'
                    : isNew
                      ? 'bg-[#0F172A] text-white'
                      : 'bg-[#2563EB] text-white'
                }`}
              >
                {displayTag}
              </span>
            )}

            {/* Top-Right Utility Control: Wishlist */}
            <div className="absolute top-1.5 right-1.5 z-10 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={handleWishlistClick}
                aria-pressed={isWishlisted}
                aria-label={isWishlisted ? `Remove ${productName} from wishlist` : `Add ${productName} to wishlist`}
                title={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
                className={`w-8 h-8 flex items-center justify-center rounded-full border transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                  isWishlisted
                    ? 'bg-rose-50 border-rose-200 text-rose-600 shadow-xs'
                    : 'bg-white/95 border-slate-200/80 text-slate-500 hover:text-rose-600 hover:border-rose-200 shadow-2xs'
                }`}
              >
                <Heart size={14} fill={isWishlisted ? 'currentColor' : 'none'} aria-hidden="true" />
              </button>
            </div>

            {/* Quick View Trigger on Desktop Hover */}
            {onQuickView && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickView(product);
                }}
                aria-label={`Quick view ${productName}`}
                className="hidden sm:inline-flex items-center gap-1 absolute bottom-2 left-1/2 -translate-x-1/2 z-10 bg-white/95 text-[#0F172A] hover:text-[#2563EB] text-[10px] font-bold h-7 px-2.5 rounded-full shadow-sm opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150 border border-slate-200/80 cursor-pointer whitespace-nowrap"
              >
                <Eye size={12} aria-hidden="true" />
                <span>{language === 'en' ? 'Quick View' : 'এক নজরে'}</span>
              </button>
            )}

            {/* Clickable Product Image */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenDetails();
              }}
              aria-label={`View ${productName}`}
              className="w-full h-full flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded-lg"
            >
              <SafeImage
                src={product.image}
                alt={productName}
                width={400}
                height={400}
                targetWidth={400}
                responsiveWidths={[200, 320, 480]}
                sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 22vw"
                loading="lazy"
                className={`w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 ${
                  isOutOfStock ? 'opacity-65 grayscale-[30%]' : ''
                }`}
                fallbackClassName="w-full h-full rounded-xl"
                fallbackIconSize={36}
              />
            </button>
          </div>

          {/* Brand & Rating Row */}
          <div className="flex items-center justify-between gap-2 mb-1 min-w-0">
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
              {brandLabel}
            </span>
            {Number(product.reviewsCount || 0) > 0 && Number(product.rating || 0) > 0 ? (
              <div className="flex items-center gap-0.5 text-amber-500 text-xs shrink-0 tabular-nums">
                <Star size={12} fill="currentColor" aria-hidden="true" />
                <span className="text-slate-700 font-bold text-[11px]">
                  {Number(product.rating).toFixed(1)}
                </span>
              </div>
            ) : (
              <span className="text-[10px] font-medium text-slate-400 shrink-0">
                No reviews yet
              </span>
            )}
          </div>

          {/* Clickable Product Name (fixed 2-line box height for equal cards) */}
          <h3 className="min-h-[2.35rem] sm:min-h-[2.5rem] mb-1.5 min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleOpenDetails();
              }}
              className="text-left font-bold text-xs sm:text-sm text-[#0F172A] line-clamp-2 leading-snug group-hover:text-[#2563EB] transition-colors cursor-pointer w-full focus-visible:outline-2 focus-visible:outline-[#2563EB] rounded"
            >
              {productName}
            </button>
          </h3>

          {/* Explicit Stock Status Row */}
          <div className="flex items-center gap-1 text-[11px] font-semibold min-h-[1.25rem]">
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
          </div>
        </div>

        {/* Footer: Pricing & Action Buttons Pinned to Bottom */}
        <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-col gap-2">
          <div className="min-h-[2.25rem] flex flex-col justify-center tabular-nums min-w-0">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="font-extrabold text-sm sm:text-base text-[#2563EB] leading-tight">
                {formatCurrency(effectivePrice)}
              </span>
              {hasDiscount && (
                <span className="text-[11px] text-slate-400 line-through leading-tight">
                  {formatCurrency(compareAtPrice)}
                </span>
              )}
            </div>
          </div>

          {onBuyNow && !isOutOfStock ? (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={isAdding}
                onClick={handleAddToCartClick}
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
                  onBuyNow(product);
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
              onClick={handleAddToCartClick}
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
});

export default ProductCard;
