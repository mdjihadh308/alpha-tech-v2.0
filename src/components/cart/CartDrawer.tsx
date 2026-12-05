import { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, ShoppingBag, Trash2, Minus, Plus, ArrowRight } from 'lucide-react';
import { useShop } from '@/context/ShopContext';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { formatCurrency, getEffectiveProductPrice } from '@/utils/currency';
import SafeImage from '@/components/common/SafeImage';
import { Button, IconButton, EmptyState } from '@/components/ui';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onCheckout: () => void;
}

export default function CartDrawer({ isOpen, onClose, onCheckout }: CartDrawerProps) {
  const { cart, removeFromCart, updateQuantity, cartTotal } = useShop();
  const { language, t } = useLanguage();
  const { siteConfig } = useStoreData();

  const rawFreeLimit = (siteConfig as any)?.free_delivery_min_amount;
  const freeLimit = rawFreeLimit !== null && rawFreeLimit !== undefined && rawFreeLimit !== '' ? Number(rawFreeLimit) : 0;
  const qualifiesForFreeShipping = Number.isFinite(freeLimit) && freeLimit > 0 && cartTotal >= freeLimit;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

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
            aria-label={t('shopping_cart')}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 200 }}
            className={`fixed top-0 right-0 h-full w-full sm:max-w-md bg-white z-[210] shadow-2xl flex flex-col font-sans ${language === 'bn' ? 'font-bn' : ''}`}
          >
            <div className="p-4 sm:p-6 border-b border-slate-100 flex items-center justify-between bg-white shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center border border-blue-100 shrink-0">
                  <ShoppingBag size={20} />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] leading-tight truncate">
                    {t('shopping_cart')}
                  </h2>
                  <span className="text-xs text-slate-500 font-semibold tabular-nums">
                    {cart.length} {language === 'bn' ? 'টি পণ্য কার্টে' : 'items added'}
                  </span>
                </div>
              </div>
              <IconButton
                variant="ghost"
                size="sm"
                onClick={onClose}
                aria-label="Close Cart"
              >
                <X size={20} />
              </IconButton>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3 custom-scrollbar">
              {cart.length === 0 ? (
                <div className="h-full min-h-[300px] flex items-center justify-center">
                  <EmptyState
                    icon={<ShoppingBag size={28} className="text-[#2563EB]" />}
                    title={t('cart_empty')}
                    description={t('cart_empty_desc')}
                    actionLabel={t('start_shopping')}
                    onAction={onClose}
                    className="border-0 shadow-none p-4"
                  />
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.id}
                    className="flex gap-3 sm:gap-4 p-3 bg-slate-50/80 rounded-2xl border border-slate-200/70"
                  >
                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-xl p-1.5 flex items-center justify-center shrink-0 border border-slate-100 overflow-hidden">
                      <SafeImage
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        className="w-full h-full object-contain"
                        fallbackClassName="w-full h-full rounded-lg"
                        fallbackIconSize={20}
                      />
                    </div>
                    <div className="flex-grow flex flex-col justify-between min-w-0">
                      <div className="flex justify-between items-start gap-2 mb-1">
                        <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] line-clamp-1 leading-snug">
                          {language === 'bn' && (item as any).name_bn ? (item as any).name_bn : item.name}
                        </h4>
                        <IconButton
                          variant="ghost"
                          size="sm"
                          onClick={() => removeFromCart(item.id)}
                          aria-label="Remove item"
                          title="Remove item"
                          className="w-7 h-7 text-slate-400 hover:text-red-600 hover:bg-red-50 shrink-0"
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <p className="text-[11px] text-slate-400 font-bold uppercase tracking-wider truncate">
                          {language === 'bn' && (item as any).category_bn ? (item as any).category_bn : item.category}
                        </p>
                        {(item.status === 'Out of Stock' ||
                          item.inStock === false ||
                          item.in_stock === false ||
                          (typeof item.stock === 'number' && item.stock <= 0)) && (
                          <span className="text-[10px] font-bold text-rose-600 shrink-0">
                            {language === 'bn' ? 'স্টক শেষ' : 'Out of Stock'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-auto">
                        <div className="inline-flex items-center bg-white rounded-xl border border-slate-200 p-0.5">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-[#2563EB] hover:bg-slate-50 transition-colors cursor-pointer"
                            aria-label="Decrease quantity"
                          >
                            <Minus size={13} strokeWidth={2.5} />
                          </button>
                          <span className="text-xs font-extrabold w-6 text-center text-[#0F172A] tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={
                              item.status === 'Out of Stock' ||
                              item.inStock === false ||
                              item.in_stock === false ||
                              item.quantity >= 99
                            }
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-600 hover:text-[#2563EB] hover:bg-slate-50 disabled:opacity-40 transition-colors cursor-pointer"
                            aria-label="Increase quantity"
                          >
                            <Plus size={13} strokeWidth={2.5} />
                          </button>
                        </div>
                        <span className="font-extrabold text-xs sm:text-sm text-[#2563EB] font-sans tabular-nums">
                          {formatCurrency(getEffectiveProductPrice(item) * (Number(item.quantity) || 1))}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-4 sm:p-6 bg-white border-t border-slate-100 space-y-3.5 shrink-0 shadow-lg">
                <div className="space-y-1.5 text-xs sm:text-sm">
                  <div className="flex justify-between text-slate-600 font-medium">
                    <span>{t('subtotal')}</span>
                    <span className="font-sans font-bold text-[#0F172A] tabular-nums">{formatCurrency(cartTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 font-medium">
                    <span>{t('shipping')}</span>
                    <span className="text-[#2563EB] font-bold">
                      {qualifiesForFreeShipping
                        ? t('free')
                        : (language === 'bn' ? 'চেকআউটে নির্ধারিত' : 'Calculated at checkout')}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm sm:text-base font-extrabold text-[#0F172A] pt-2.5 border-t border-slate-100">
                    <span>{t('total_amount')}</span>
                    <span className="font-sans text-[#2563EB] tabular-nums">{formatCurrency(cartTotal)}</span>
                  </div>
                </div>

                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => onCheckout()}
                  rightIcon={<ArrowRight size={18} />}
                >
                  {t('proceed_checkout')}
                </Button>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
