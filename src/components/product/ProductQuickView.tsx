import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Star, Heart, ShoppingCart, Plus, Minus, Check, RefreshCw } from 'lucide-react';
import { Product } from '@/types';
import { useShop } from '@/context/ShopContext';
import { useLanguage } from '@/context/LanguageContext';
import { fetchProductDetail } from '@/lib/apiClient';
import { formatCurrency, getCompareAtProductPrice, getEffectiveProductPrice } from '@/utils/currency';
import SafeImage from '@/components/common/SafeImage';
import { Button, IconButton, Badge } from '@/components/ui';

interface ProductQuickViewProps {
  product: Product | null;
  onClose: () => void;
}

function mergeProductDetail(base: Product | null, detail: Product | null): Product | null {
  if (!base) return null;
  if (!detail || detail.id !== base.id) return base;
  return {
    ...base,
    ...detail,
    id: base.id,
    price: typeof detail.price === 'number' && !Number.isNaN(detail.price) ? detail.price : base.price,
    discount_price: detail.discount_price !== undefined ? detail.discount_price : base.discount_price,
    originalPrice: detail.originalPrice !== undefined ? detail.originalPrice : base.originalPrice,
    stock: typeof detail.stock === 'number' && !Number.isNaN(detail.stock) ? detail.stock : base.stock,
    inStock: detail.inStock !== undefined ? detail.inStock : base.inStock,
    in_stock: detail.in_stock !== undefined ? detail.in_stock : base.in_stock,
    brand: detail.brand || base.brand,
    sku: detail.sku || base.sku,
    image: detail.image || base.image,
    images: detail.images && detail.images.length > 0 ? detail.images : base.images,
    specs: detail.specs && detail.specs.length > 0 ? detail.specs : base.specs,
    description: detail.description || base.description,
    description_bn: detail.description_bn || base.description_bn,
  };
}

export default function ProductQuickView({ product, onClose }: ProductQuickViewProps) {
  const { addToCart, toggleWishlist, isInWishlist } = useShop();
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [enrichedDetail, setEnrichedDetail] = useState<Product | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const { language, t } = useLanguage();

  const loadFullDetails = useCallback(
    async (target: Product, force = false) => {
      setDetailLoading(true);
      setDetailError(false);
      try {
        const full = await fetchProductDetail(target.id, { force });
        setEnrichedDetail(full);
      } catch {
        setDetailError(true);
      } finally {
        setDetailLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    setQuantity(1);
    setAdded(false);
    setEnrichedDetail(null);
    setDetailError(false);
    setDetailLoading(false);

    if (!product) return;
    if (!product.description || !product.specs || product.specs.length === 0) {
      let cancelled = false;
      setDetailLoading(true);
      fetchProductDetail(product.id)
        .then((full) => {
          if (!cancelled) {
            setEnrichedDetail(full);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setDetailError(true);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setDetailLoading(false);
          }
        });
      return () => {
        cancelled = true;
      };
    }
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  const effectiveProduct = useMemo(
    () => mergeProductDetail(product, enrichedDetail),
    [product, enrichedDetail]
  );

  const inStock =
    !!effectiveProduct &&
    effectiveProduct.status !== 'Out of Stock' &&
    effectiveProduct.inStock !== false &&
    effectiveProduct.in_stock !== false &&
    (typeof effectiveProduct.available_qty !== 'number' || effectiveProduct.available_qty > 0) &&
    (typeof effectiveProduct.stock !== 'number' || effectiveProduct.stock > 0);

  const handleAddToCart = () => {
    if (!effectiveProduct || !inStock) return;
    addToCart(effectiveProduct, quantity);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  };

  const isWishlisted = effectiveProduct ? isInWishlist(effectiveProduct.id) : false;

  return (
    <AnimatePresence>
      {effectiveProduct && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-4"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 16 }}
            onClick={(e) => e.stopPropagation()}
            className="relative bg-white rounded-2xl sm:rounded-3xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col md:flex-row border border-slate-200/80 font-sans"
          >
            <IconButton
              variant="outline"
              size="sm"
              pill
              onClick={onClose}
              aria-label="Close quick view"
              className="absolute top-3.5 right-3.5 sm:top-5 sm:right-5 z-20 bg-white/95 shadow-sm"
            >
              <X size={18} />
            </IconButton>

            {/* Left: Product Image */}
            <div className="md:w-1/2 bg-slate-50 p-6 sm:p-10 flex items-center justify-center relative overflow-hidden border-b md:border-b-0 md:border-r border-slate-100">
              <div className="w-full max-w-[280px] sm:max-w-[320px] aspect-square relative z-10 flex items-center justify-center">
                <SafeImage
                  src={effectiveProduct.image}
                  alt={effectiveProduct.name}
                  width={320}
                  height={320}
                  targetWidth={480}
                  responsiveWidths={[240, 360, 480]}
                  sizes="(max-width: 768px) 80vw, 320px"
                  loading="lazy"
                  className="w-full h-full object-contain drop-shadow-md"
                  fallbackClassName="w-full h-full rounded-2xl"
                  fallbackIconSize={48}
                />
              </div>
            </div>

            {/* Right: Content */}
            <div className="md:w-1/2 p-5 sm:p-8 flex flex-col relative z-10">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pr-8">
                <Badge variant="primary" pill className={language === 'bn' ? 'font-bn' : ''}>
                  {language === 'bn' && effectiveProduct.category_bn ? effectiveProduct.category_bn : effectiveProduct.category}
                </Badge>
                {Number(effectiveProduct.reviewsCount || 0) > 0 && Number(effectiveProduct.rating || 0) > 0 ? (
                  <div className="flex items-center gap-1 tabular-nums">
                    <Star size={15} className="fill-amber-400 text-amber-400" />
                    <span className="text-sm font-bold text-[#0F172A]">{Number(effectiveProduct.rating).toFixed(1)}</span>
                    <span className={`text-xs text-slate-400 font-medium ml-0.5 ${language === 'bn' ? 'font-bn' : ''}`}>
                      ({effectiveProduct.reviewsCount} {language === 'bn' ? 'টি রিভিউ' : 'Reviews'})
                    </span>
                  </div>
                ) : (
                  <span className={`text-xs text-slate-400 font-medium ${language === 'bn' ? 'font-bn' : ''}`}>
                    {language === 'bn' ? 'এখনও কোনো রিভিউ নেই' : 'No reviews yet'}
                  </span>
                )}
              </div>

              <h2 className={`font-display text-xl sm:text-2xl font-bold text-[#0F172A] mb-3 leading-snug tracking-tight ${language === 'bn' ? 'font-bn' : ''}`}>
                {language === 'bn' && effectiveProduct.name_bn ? effectiveProduct.name_bn : effectiveProduct.name}
              </h2>

              {(() => {
                const effectivePrice = getEffectiveProductPrice(effectiveProduct);
                const compareAtPrice = getCompareAtProductPrice(effectiveProduct);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div className="flex items-baseline gap-3 tabular-nums">
                      <span className="text-2xl sm:text-3xl font-extrabold text-[#2563EB] tracking-tight">
                        {formatCurrency(effectivePrice)}
                      </span>
                      {compareAtPrice > effectivePrice && (
                        <span className="text-base sm:text-lg text-slate-400 line-through font-semibold">
                          {formatCurrency(compareAtPrice)}
                        </span>
                      )}
                    </div>
                    <Badge variant={inStock ? 'success' : 'danger'} pill>
                      {inStock
                        ? language === 'bn'
                          ? 'স্টকে আছে'
                          : 'In Stock'
                        : language === 'bn'
                          ? 'স্টক শেষ'
                          : 'Out of Stock'}
                    </Badge>
                  </div>
                );
              })()}

              {detailLoading && !effectiveProduct.description ? (
                <div className="space-y-2 mb-6" aria-busy="true">
                  <div className="h-3.5 w-full rounded bg-slate-100 animate-pulse" />
                  <div className="h-3.5 w-5/6 rounded bg-slate-100 animate-pulse" />
                  <div className="h-3.5 w-2/3 rounded bg-slate-100 animate-pulse" />
                </div>
              ) : (
                <div className="mb-6 space-y-2">
                  <p className={`text-slate-600 font-medium leading-relaxed text-sm line-clamp-4 ${language === 'bn' ? 'font-bn' : ''}`}>
                    {(language === 'bn' && effectiveProduct.description_bn)
                      ? effectiveProduct.description_bn
                      : (effectiveProduct.description || effectiveProduct.short_description || 'Genuine premium tech hardware backed by official brand warranty and bench-tested in our engineering lab.')}
                  </p>
                  {detailError && product && (
                    <button
                      type="button"
                      onClick={() => loadFullDetails(product, true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:text-[#1E3A8A] cursor-pointer"
                    >
                      <RefreshCw size={12} />
                      <span>{language === 'bn' ? 'বিস্তারিত তথ্য পুনরায় লোড করুন' : 'Retry full details'}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="mt-auto space-y-5 pt-4 border-t border-slate-100">
                {/* Quantity */}
                <div className="flex items-center justify-between sm:justify-start gap-4">
                  <span className={`text-xs font-bold uppercase tracking-wider text-slate-500 ${language === 'bn' ? 'font-bn' : ''}`}>
                    {language === 'en' ? 'Quantity' : 'পরিমাণ'}
                  </span>
                  <div className="inline-flex items-center bg-slate-50 rounded-xl p-1 gap-3 border border-slate-200/80">
                    <IconButton
                      variant="outline"
                      size="sm"
                      aria-label="Decrease quantity"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    >
                      <Minus size={15} strokeWidth={2.5} />
                    </IconButton>
                    <span className="text-base font-extrabold w-7 text-center text-[#0F172A] tabular-nums">
                      {quantity}
                    </span>
                    <IconButton
                      variant="outline"
                      size="sm"
                      aria-label="Increase quantity"
                      disabled={!inStock || quantity >= 99}
                      onClick={() => setQuantity(Math.min(99, quantity + 1))}
                    >
                      <Plus size={15} strokeWidth={2.5} />
                    </IconButton>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <Button
                    variant={added ? 'success' : 'primary'}
                    size="lg"
                    onClick={handleAddToCart}
                    disabled={added || !inStock}
                    leftIcon={
                      !inStock ? undefined : added ? <Check size={18} strokeWidth={2.5} /> : <ShoppingCart size={18} strokeWidth={2.2} />
                    }
                    className={`flex-1 ${language === 'bn' ? 'font-bn' : ''}`}
                  >
                    {!inStock
                      ? (language === 'en' ? 'Out of Stock' : 'স্টক শেষ')
                      : added
                        ? (language === 'en' ? 'Added to Cart' : 'সফলভাবে যোগ করা হয়েছে')
                        : t('add_to_cart')}
                  </Button>

                  <Button
                    variant={isWishlisted ? 'danger' : 'outline'}
                    size="lg"
                    aria-label={isWishlisted ? 'Remove from Wishlist' : 'Add to Wishlist'}
                    onClick={() => toggleWishlist(effectiveProduct)}
                    leftIcon={<Heart size={18} fill={isWishlisted ? 'currentColor' : 'none'} />}
                    className="sm:w-auto"
                  >
                    <span className="sm:hidden">{t('wishlist')}</span>
                  </Button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
