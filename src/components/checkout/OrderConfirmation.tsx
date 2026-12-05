import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Package, Truck, ArrowRight, ShoppingBag } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { formatCurrency } from '@/utils/currency';
import { ConfirmedOrderSummary } from './Checkout';
import { Button, Badge } from '@/components/ui';

interface OrderConfirmationProps {
  orderId: string;
  orderDetails?: ConfirmedOrderSummary | null;
  onClose: () => void;
  onTrack: () => void;
}

export default function OrderConfirmation({ orderId, orderDetails, onClose, onTrack }: OrderConfirmationProps) {
  const { language, t } = useLanguage();
  const { user } = useAuth();
  const displayOrderNumber = orderDetails?.orderNumber || (orderId.startsWith('AT-') ? orderId : orderId.slice(-8).toUpperCase());

  return (
    <div className={`max-w-3xl mx-auto px-4 py-12 sm:py-16 text-center font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <motion.div
        initial={{ scale: 0.5, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: 'spring', damping: 15 }}
        className="w-20 h-20 sm:w-24 sm:h-24 bg-emerald-50 text-emerald-600 border border-emerald-200 rounded-full flex items-center justify-center mx-auto mb-8 shadow-sm"
      >
        <CheckCircle2 size={44} strokeWidth={2.5} />
      </motion.div>

      <motion.h1
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.15 }}
        className="font-display text-3xl sm:text-4xl md:text-5xl font-extrabold text-[#0F172A] mb-3 tracking-tight"
      >
        {language === 'en' ? 'Order' : 'অর্ডার'}{' '}
        <span className="text-[#2563EB]">{language === 'en' ? 'Confirmed!' : 'নিশ্চিত!'}</span>
      </motion.h1>

      <motion.p
        initial={{ y: 16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.25 }}
        className="text-slate-600 text-sm sm:text-base mb-8 max-w-lg mx-auto leading-relaxed"
      >
        {t('order_success_desc').replace('{id}', displayOrderNumber)}
      </motion.p>

      {orderDetails && (
        <div className="max-w-xl mx-auto mb-10 space-y-3">
          <div className="inline-flex flex-wrap items-center justify-center gap-3 sm:gap-4 px-4 sm:px-6 py-3.5 rounded-2xl bg-white border border-slate-200/80 shadow-2xs text-xs font-semibold text-slate-600">
            <span>
              {language === 'en' ? 'Order Number' : 'অর্ডার নম্বর'}:{' '}
              <strong className="text-[#0F172A] font-mono tabular-nums">{displayOrderNumber}</strong>
            </span>
            {orderDetails.paymentMethod && (
              <span>
                Method: <strong className="text-[#0F172A]">{orderDetails.paymentMethod}</strong>
              </span>
            )}
            {orderDetails.paymentStatus && (
              <Badge variant={orderDetails.paymentStatus === 'PAID' ? 'success' : 'warning'}>
                {orderDetails.paymentStatus}
              </Badge>
            )}
            {orderDetails.discountAmount !== undefined && orderDetails.discountAmount > 0 && (
              <span>
                {language === 'en' ? 'Discount' : 'ছাড়'}:{' '}
                <strong className="text-emerald-600 tabular-nums">-{formatCurrency(orderDetails.discountAmount)}</strong>
              </span>
            )}
            {orderDetails.deliveryFee !== undefined && (
              <span>
                {t('shipping')}:{' '}
                <strong className="text-[#0F172A] tabular-nums">
                  {orderDetails.deliveryFee === 0 ? t('free') : formatCurrency(orderDetails.deliveryFee)}
                </strong>
              </span>
            )}
            {orderDetails.total !== undefined && (
              <span>
                {t('total_amount')}:{' '}
                <strong className="text-[#2563EB] font-extrabold tabular-nums">{formatCurrency(orderDetails.total)}</strong>
              </span>
            )}
          </div>
          {orderDetails.paymentMethod && orderDetails.paymentMethod !== 'COD' && !orderDetails.gatewayConnected && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-2.5">
              Payment for <strong>{orderDetails.paymentMethod}</strong> is recorded as{' '}
              <strong>{orderDetails.paymentStatus || 'PENDING'}</strong> and awaits administrator verification before final settlement.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 mb-12">
        <StatusStep icon={<Package size={22} />} label={t('processing')} active />
        <StatusStep icon={<Truck size={22} />} label={t('shipping')} />
        <StatusStep icon={<ShoppingBag size={22} />} label={t('delivered')} />
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
        {user && (
          <Button
            variant="primary"
            size="lg"
            onClick={onTrack}
            rightIcon={<ArrowRight size={18} />}
            className="w-full sm:w-auto"
          >
            {t('track_order')}
          </Button>
        )}
        <Button
          variant="outline"
          size="lg"
          onClick={onClose}
          className="w-full sm:w-auto"
        >
          {t('continue_shopping')}
        </Button>
      </div>
    </div>
  );
}

function StatusStep({ icon, label, active }: { icon: ReactNode; label: string; active?: boolean }) {
  return (
    <div
      className={`p-5 rounded-2xl border flex flex-col items-center gap-2.5 transition-all ${
        active
          ? 'border-[#2563EB]/40 bg-blue-50/70 text-[#2563EB]'
          : 'border-slate-200/80 bg-white text-slate-400'
      }`}
    >
      <div>{icon}</div>
      <span className="text-[11px] font-bold uppercase tracking-wider">{label}</span>
    </div>
  );
}
