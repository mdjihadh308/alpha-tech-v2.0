import { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Heart, Trash2, ShoppingCart } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { useLanguage } from '@/context/LanguageContext';
import { formatCurrency, getEffectiveProductPrice } from '@/utils/currency';
import SafeImage from '@/components/common/SafeImage';
import { Button, IconButton, Badge, EmptyState } from '@/components/ui';

interface WishlistDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function WishlistDrawer({ isOpen, onClose }: WishlistDrawerProps) {
  const { wishlist, toggleWishlist, addToCart } = useShop();
  const { language, t } = useLanguage();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const moveToCart = (item: any) => {
    if (
      item.status === 'Out of Stock' ||
      item.inStock === false ||
      item.in_stock === false ||
      (typeof item.stock === 'number' && item.stock <= 0)
    ) {
      return;
    }
    addToCart(item);
    toggleWishlist(item);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[200]"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={language === 'en' ? 'My Wishlist' : 'আমার উইশলিস্ট'}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className={`fixed top-0 right-0 h-full w-full sm:max-w-md bg-white z-[210] shadow-2xl flex flex-col font-sans ${language === 'bn' ? 'font-bn' : ''}`}
          >
            <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-red-50 text-red-500 flex items-center justify-center border border-red-100 shrink-0">
                  <Heart size={20} fill="currentColor" />
                </div>
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] truncate">
                    {language === 'en' ? 'My Wishlist' : 'আমার উইশলিস্ট'}
                  </h2>
                  <Badge variant="neutral">
                    {wishlist.length} {language === 'bn' ? 'টি' : ''}
                  </Badge>
                </div>
              </div>
              <IconButton
                variant="ghost"
                size="sm"
                aria-label="Close wishlist"
                onClick={onClose}
              >
                <X size={20} />
              </IconButton>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 custom-scrollbar">
              {wishlist.length === 0 ? (
                <div className="h-full min-h-[300px] flex items-center justify-center">
                  <EmptyState
                    icon={<Heart size={28} className="text-slate-400" />}
                    title={language === 'en' ? 'Wishlist is empty' : 'উইশলিস্ট খালি'}
                    description={
                      language === 'en'
                        ? 'Save your favorite premium items to buy them later.'
                        : 'আপনার পছন্দের পণ্যগুলো পরে কেনার জন্য উইশলিস্টে সংরক্ষণ করুন।'
                    }
                    actionLabel={language === 'en' ? 'Explore Products' : 'পণ্যগুলো দেখুন'}
                    onAction={onClose}
                    className="border-0 shadow-none p-4"
                  />
                </div>
              ) : (
                wishlist.map((item) => {
                  const isOutOfStock =
                    item.status === 'Out of Stock' ||
                    item.inStock === false ||
                    item.in_stock === false ||
                    (typeof item.stock === 'number' && item.stock <= 0);
                  return (
                    <div
                      key={item.id}
                      className="flex gap-3 sm:gap-4 p-3 bg-slate-50/80 rounded-2xl border border-slate-200/70"
                    >
                      <div className="w-18 h-18 sm:w-20 sm:h-20 bg-white rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1.5 border border-slate-100">
                        <SafeImage
                          src={item.image}
                          alt={item.name}
                          loading="lazy"
                          className="w-full h-full object-contain"
                          fallbackClassName="w-full h-full rounded-lg"
                          fallbackIconSize={20}
                        />
                      </div>
                      <div className="flex-grow flex flex-col min-w-0">
                        <div className="flex justify-between items-start gap-2 mb-1">
                          <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] line-clamp-1">
                            {language === 'bn' && item.name_bn ? item.name_bn : item.name}
                          </h4>
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label="Remove from wishlist"
                            onClick={() => toggleWishlist(item)}
                            className="w-7 h-7 text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                          >
                            <Trash2 size={15} />
                          </IconButton>
                        </div>
                        <p className="text-[11px] text-slate-400 mb-3 font-bold uppercase tracking-wider truncate">
                          {language === 'bn' && item.category_bn ? item.category_bn : item.category}
                        </p>

                        <div className="mt-auto flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-[#0F172A] font-sans tabular-nums">
                            {formatCurrency(getEffectiveProductPrice(item))}
                          </span>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isOutOfStock}
                            onClick={() => moveToCart(item)}
                            leftIcon={<ShoppingCart size={13} />}
                          >
                            {isOutOfStock
                              ? (language === 'en' ? 'Out of Stock' : 'স্টক শেষ')
                              : t('add_to_cart')}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
