import { useState, useEffect, useCallback, useRef, FormEvent, ChangeEvent } from 'react';
import { useShop } from '@/context/ShopContext';
import {
  Truck,
  ShieldCheck,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  Loader2,
  Smartphone,
  Building2,
  Globe,
  Tag,
  X,
  AlertCircle,
  RefreshCw,
  Upload,
  FileText,
  Info,
  Copy,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatCurrency, getEffectiveProductPrice } from '@/utils/currency';
import { useLanguage } from '@/context/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import { mapDeliveryArea } from '@/lib/mappers';
import { PaymentMethodCode, PaymentMethodConfig } from '@/types';
import SafeImage from '@/components/common/SafeImage';
import { Button, IconButton, Badge, FormInput, FormSelect, EmptyState } from '@/components/ui';

export interface ConfirmedOrderSummary {
  orderNumber?: string;
  deliveryFee?: number;
  discountAmount?: number;
  total?: number;
  paymentMethod?: PaymentMethodCode;
  paymentStatus?: string;
  gatewayConnected?: boolean;
}

interface CheckoutProps {
  onBack: () => void;
  onSuccess: (orderId: string, details?: ConfirmedOrderSummary) => void;
  directCheckoutItem?: any;
}

interface AppliedCoupon {
  code: string;
  discount_amount: number;
  type: 'fixed' | 'percent';
}

interface PendingProofOrder {
  orderId: string;
  orderNumber: string;
  paymentId: string;
  proofUploadToken?: string;
  deliveryFee: number;
  discountAmount: number;
  total: number;
  paymentMethod: PaymentMethodCode;
  paymentStatus: string;
  gatewayConnected: boolean;
  bankName: string;
  senderAccount: string;
  transactionId: string;
}

interface ShippingQuote {
  delivery_area_id: string;
  name: string;
  name_bn?: string | null;
  base_shipping_charge: number;
  shipping_fee: number;
  is_free_shipping: boolean;
  free_shipping_reason?: string | null;
  estimated_days?: string | null;
  estimated_days_bn?: string | null;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `chk-${crypto.randomUUID()}`;
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function roundCurrency(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export default function Checkout({ onBack, onSuccess, directCheckoutItem }: CheckoutProps) {
  const { cart, cartLoading, clearCart } = useShop();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { language, t } = useLanguage();
  const [loading, setLoading] = useState(false);

  // Payment methods from GET /api/payment-methods
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodConfig[]>([]);
  const [methodsLoading, setMethodsLoading] = useState(true);
  const [methodsError, setMethodsError] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodCode | ''>('');

  // Manual Bank / Proof Upload states
  const [bankName, setBankName] = useState('');
  const [senderAccount, setSenderAccount] = useState('');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [pendingProofOrder, setPendingProofOrder] = useState<PendingProofOrder | null>(null);
  const [proofUploadError, setProofUploadError] = useState<string | null>(null);
  const proofInputRef = useRef<HTMLInputElement>(null);

  // Idempotency key for current checkout attempt
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  // Authoritative delivery areas & backend-calculated shipping quote
  const [deliveryAreas, setDeliveryAreas] = useState<any[]>([]);
  const [areasLoading, setAreasLoading] = useState(true);
  const [areasError, setAreasError] = useState<string | null>(null);
  const [selectedArea, setSelectedArea] = useState<any>(null);
  const [shippingQuote, setShippingQuote] = useState<ShippingQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const quoteRequestSeqRef = useRef(0);

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);

  // Form value states
  const [firstName, setFirstName] = useState(user?.name?.split(' ')[0] || '');
  const [lastName, setLastName] = useState(user?.name?.split(' ').slice(1).join(' ') || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const defaultAreaIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user) return;
    if (!firstName && user.name) setFirstName(user.name.split(' ')[0] || '');
    if (!lastName && user.name) setLastName(user.name.split(' ').slice(1).join(' ') || '');
    if (!email && user.email) setEmail(user.email);
    if (!phone && user.phone) setPhone(user.phone);
  }, [user, firstName, lastName, email, phone]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    apiFetch('/api/addresses')
      .then((res) => {
        if (!active || !res?.success || !Array.isArray(res.data) || res.data.length === 0) return;
        const preferred = res.data.find((a: any) => a.is_default) || res.data[0];
        if (!preferred) return;
        setAddress((prev) => prev || preferred.street_address || '');
        setCity((prev) => prev || preferred.city || '');
        setPostalCode((prev) => prev || preferred.postal_code || '');
        if (preferred.delivery_area_id) {
          defaultAreaIdRef.current = String(preferred.delivery_area_id);
        }
      })
      .catch(() => {
        // ignore address prefill errors
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const loadDeliveryAreas = useCallback(async () => {
    setAreasLoading(true);
    setAreasError(null);
    try {
      const res = await apiFetch('/api/delivery-areas');
      if (!res?.success || !Array.isArray(res.data)) {
        throw new Error(res?.error?.message || 'Failed to load delivery areas');
      }
      const mapped = res.data.map(mapDeliveryArea).filter((d: any) => d.active !== false && d.id);
      setDeliveryAreas(mapped);
      setSelectedArea((prev: any) => {
        if (prev) return mapped.find((a: any) => a.id === prev.id) || null;
        if (defaultAreaIdRef.current) return mapped.find((a: any) => a.id === defaultAreaIdRef.current) || null;
        return null;
      });
    } catch (err: any) {
      console.error('Failed to load delivery areas:', err);
      setDeliveryAreas([]);
      setSelectedArea(null);
      setAreasError(err?.message || 'Delivery areas unavailable, please try again');
    } finally {
      setAreasLoading(false);
    }
  }, []);

  const loadPaymentMethods = useCallback(async () => {
    setMethodsLoading(true);
    setMethodsError(null);
    try {
      const res = await apiFetch('/api/payment-methods');
      if (!res?.success || !Array.isArray(res.data)) {
        throw new Error(res?.error?.message || 'Failed to load payment methods');
      }
      const enabledMethods = (res.data as PaymentMethodConfig[]).filter((m) => m.enabled);
      setPaymentMethods(enabledMethods);
      if (enabledMethods.length > 0) {
        setPaymentMethod((prev) =>
          prev && enabledMethods.some((m) => m.code === prev) ? prev : enabledMethods[0].code
        );
      } else {
        setPaymentMethod('');
      }
    } catch (err: any) {
      console.error('Failed to load payment methods:', err);
      setPaymentMethods([]);
      setPaymentMethod('');
      setMethodsError(err?.message || 'Payment unavailable');
    } finally {
      setMethodsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDeliveryAreas();
    loadPaymentMethods();
  }, [loadDeliveryAreas, loadPaymentMethods]);

  useEffect(() => {
    setPendingProofOrder(null);
    setProofUploadError(null);
  }, [user?.id]);

  const validDirectItem =
    directCheckoutItem &&
    typeof directCheckoutItem === 'object' &&
    !('nativeEvent' in directCheckoutItem) &&
    typeof directCheckoutItem.id === 'string' &&
    directCheckoutItem.id.trim().length > 0
      ? directCheckoutItem
      : null;

  const checkoutItems = validDirectItem ? [validDirectItem] : cart;
  const itemSignature = JSON.stringify(checkoutItems.map((i: any) => [i.id, i.quantity]));

  useEffect(() => {
    if (!pendingProofOrder) {
      idempotencyKeyRef.current = generateIdempotencyKey();
    }
  }, [itemSignature, paymentMethod, selectedArea?.id, appliedCoupon?.code, pendingProofOrder]);

  const fetchShippingQuote = useCallback(
    async (areaId: string, itemsSnapshot: any[]) => {
      const seq = ++quoteRequestSeqRef.current;
      setQuoteLoading(true);
      setQuoteError(null);
      try {
        const res = await apiFetch('/api/shipping/calculate', {
          method: 'POST',
          body: JSON.stringify({
            delivery_area_id: areaId,
            items: itemsSnapshot.map((item: any) => ({
              product_id: item.id,
              quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
            })),
          }),
        });
        if (seq !== quoteRequestSeqRef.current) return;
        if (!res?.success || !res.data) {
          throw new Error(res?.error?.message || 'Unable to fetch shipping fee');
        }
        setShippingQuote(res.data as ShippingQuote);
      } catch (err: any) {
        if (seq !== quoteRequestSeqRef.current) return;
        setShippingQuote(null);
        setQuoteError(err?.message || 'Selected delivery area is unavailable.');
        if (String(err?.message || '').toLowerCase().includes('unavailable') || String(err?.code || '') === 'INVALID_DELIVERY_AREA') {
          loadDeliveryAreas();
        }
      } finally {
        if (seq === quoteRequestSeqRef.current) {
          setQuoteLoading(false);
        }
      }
    },
    [loadDeliveryAreas]
  );

  useEffect(() => {
    if (!selectedArea?.id) {
      quoteRequestSeqRef.current += 1;
      setShippingQuote(null);
      setQuoteError(null);
      setQuoteLoading(false);
      return;
    }
    const itemsList =
      directCheckoutItem &&
      typeof directCheckoutItem === 'object' &&
      !('nativeEvent' in directCheckoutItem) &&
      typeof directCheckoutItem.id === 'string' &&
      directCheckoutItem.id.trim().length > 0
        ? [directCheckoutItem]
        : cart;
    fetchShippingQuote(selectedArea.id, itemsList);
  }, [selectedArea?.id, itemSignature, directCheckoutItem, cart, fetchShippingQuote]);

  const subTotal = roundCurrency(
    checkoutItems.reduce((acc: number, item: any) => {
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      return acc + getEffectiveProductPrice(item) * qty;
    }, 0)
  );

  const hasValidShippingQuote = Boolean(
    selectedArea &&
      shippingQuote &&
      shippingQuote.delivery_area_id === selectedArea.id &&
      !quoteError
  );
  const shippingFee = hasValidShippingQuote ? roundCurrency(Number(shippingQuote!.shipping_fee)) : 0;
  const isFreeShipping = Boolean(
    hasValidShippingQuote && shippingQuote!.shipping_fee === 0 && shippingQuote!.is_free_shipping
  );
  const discountAmount = appliedCoupon
    ? roundCurrency(Math.min(subTotal, Math.max(0, Number(appliedCoupon.discount_amount) || 0)))
    : 0;
  const checkoutTotal = roundCurrency(Math.max(0, subTotal - discountAmount + shippingFee));

  const areasUnavailable = !areasLoading && (Boolean(areasError) || deliveryAreas.length === 0);

  const availableMethods = paymentMethods;
  const methodsUnavailable = !methodsLoading && (Boolean(methodsError) || availableMethods.length === 0);
  const activeMethodConfig = availableMethods.find((m) => m.code === paymentMethod) || null;
  const placeOrderDisabled =
    loading ||
    areasLoading ||
    areasUnavailable ||
    quoteLoading ||
    Boolean(quoteError) ||
    methodsLoading ||
    methodsUnavailable ||
    !activeMethodConfig;

  const handleProofChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setProofFile(null);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast(language === 'en' ? 'Proof file must under 5 MB.' : 'প্রুফ ফাইল ৫ এমবির কম হতে হবে।', 'error');
      e.target.value = '';
      return;
    }
    if (!/\.(jpe?g|png|webp|pdf)$/i.test(file.name)) {
      showToast(language === 'en' ? 'Only JPG, PNG, WebP or PDF receipts are allowed.' : 'শুধুমাত্র JPG, PNG, WebP বা PDF রসিদ অনুমোদিত।', 'error');
      e.target.value = '';
      return;
    }
    setProofFile(file);
  };

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError(language === 'en' ? 'Please enter a coupon code.' : 'অনুগ্রহ করে একটি কুপন কোড লিখুন।');
      return;
    }
    setCouponLoading(true);
    setCouponError(null);
    try {
      const res = await apiFetch('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code, subtotal: subTotal }),
      });
      if (!res?.success || !res.data) {
        throw new Error(res?.error?.message || 'Invalid coupon code.');
      }
      setAppliedCoupon({
        code: String(res.data.code || code).toUpperCase(),
        discount_amount: Number(res.data.discount_amount) || 0,
        type: res.data.type === 'percent' ? 'percent' : 'fixed',
      });
      setCouponInput(String(res.data.code || code).toUpperCase());
      showToast(
        language === 'en'
          ? `Coupon ${String(res.data.code || code).toUpperCase()} applied!`
          : `কুপন ${String(res.data.code || code).toUpperCase()} প্রয়োগ করা হয়েছে!`,
        'success'
      );
    } catch (err: any) {
      setAppliedCoupon(null);
      setCouponError(err?.message || (language === 'en' ? 'Invalid or expired coupon.' : 'কুপনটি বৈধ নয় বা মেয়াদ শেষ।'));
    } finally {
      setCouponLoading(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponError(null);
  };

  const uploadProofAndFinalize = async (pending: PendingProofOrder, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    if (pending.bankName) fd.append('bank_name', pending.bankName);
    if (pending.senderAccount) fd.append('sender_account', pending.senderAccount);
    if (pending.transactionId) fd.append('trx_id', pending.transactionId);
    if (pending.proofUploadToken) fd.append('proof_upload_token', pending.proofUploadToken);
    if (!validDirectItem) fd.append('clear_cart', 'true');

    await apiFetch(`/api/payments/${pending.paymentId}/proof`, {
      method: 'POST',
      headers: pending.proofUploadToken ? { 'X-Proof-Upload-Token': pending.proofUploadToken } : {},
      body: fd,
    });

    setPendingProofOrder(null);
    setProofUploadError(null);
    if (!validDirectItem) {
      clearCart();
    }
    idempotencyKeyRef.current = generateIdempotencyKey();
    showToast(language === 'en' ? 'Order placed successfully!' : 'অর্ডার সফলভাবে সম্পন্ন হয়েছে!', 'success');
    onSuccess(pending.orderId, {
      orderNumber: pending.orderNumber,
      deliveryFee: pending.deliveryFee,
      discountAmount: pending.discountAmount,
      total: pending.total,
      paymentMethod: pending.paymentMethod,
      paymentStatus: pending.paymentStatus,
      gatewayConnected: pending.gatewayConnected,
    });
  };

  const handleRetryProofUpload = async () => {
    if (!pendingProofOrder) return;
    if (!proofFile) {
      const msg =
        language === 'en'
          ? 'Please select a valid payment receipt file (JPG, PNG, WebP, or PDF) before retrying.'
          : 'পুনরায় চেষ্টা করার আগে অনুগ্রহ করে একটি বৈধ পেমেন্ট রসিদ ফাইল নির্বাচন করুন।';
      setProofUploadError(msg);
      showToast(msg, 'error');
      return;
    }

    setLoading(true);
    setProofUploadError(null);
    try {
      await uploadProofAndFinalize(pendingProofOrder, proofFile);
    } catch (proofErr: any) {
      console.error('Retry proof upload failed:', proofErr);
      const errMsg =
        proofErr?.message ||
        (language === 'en'
          ? 'Proof upload failed. Your order and cart are preserved — please retry.'
          : 'রসিদ আপলোড ব্যর্থ হয়েছে। আপনার অর্ডার এবং কার্ট সংরক্ষিত আছে — অনুগ্রহ করে আবার চেষ্টা করুন।');
      setProofUploadError(errMsg);
      showToast(errMsg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (pendingProofOrder) {
      await handleRetryProofUpload();
      return;
    }

    if (areasUnavailable || deliveryAreas.length === 0) {
      showToast(
        language === 'en' ? 'Delivery areas unavailable, please try again.' : 'ডেলিভারি এলাকা পাওয়া যায়নি, আবার চেষ্টা করুন।',
        'error'
      );
      return;
    }
    if (!selectedArea || !selectedArea.id) {
      showToast(t('select_area'), 'error');
      return;
    }
    if (quoteLoading || quoteError || !hasValidShippingQuote) {
      showToast(
        quoteError || (language === 'en' ? 'Please wait for shipping fee calculation.' : 'শিপিং চার্জ হিসাব হওয়া পর্যন্ত অপেক্ষা করুন।'),
        'error'
      );
      return;
    }
    if (methodsUnavailable || !activeMethodConfig || !paymentMethod) {
      showToast(
        language === 'en' ? 'Payment methods unavailable, please try again.' : 'পেমেন্ট পদ্ধতি পাওয়া যায়নি, আবার চেষ্টা করুন।',
        'error'
      );
      return;
    }

    const formData = new FormData(e.currentTarget);
    const trimmedFirst = (formData.get('firstName') as string)?.trim() || '';
    const trimmedLast = (formData.get('lastName') as string)?.trim() || '';
    const trimmedEmail = (formData.get('email') as string)?.trim() || '';
    const trimmedPhone = ((formData.get('phone') as string) || '').replace(/[\s-]/g, '').trim();
    const trimmedAddress = (formData.get('address') as string)?.trim() || '';
    const trimmedCity = (formData.get('city') as string)?.trim() || '';
    const trimmedPostal = (formData.get('postalCode') as string)?.trim() || '';
    const fullName = `${trimmedFirst} ${trimmedLast}`.trim();

    if (fullName.length < 2 || trimmedAddress.length < 5 || trimmedCity.length < 2 || trimmedPostal.length < 2) {
      showToast(language === 'en' ? 'Please complete all required shipping fields.' : 'অনুগ্রহ করে সকল প্রয়োজনীয় ঠিকানা তথ্য পূরণ করুন।', 'error');
      return;
    }

    if (trimmedPhone.length < 10) {
      showToast(language === 'en' ? 'Please enter a valid phone number (at least 10 digits).' : 'অনুগ্রহ করে সঠিক ফোন নম্বর দিন (কমপক্ষে ১০ ডিজিট)।', 'error');
      return;
    }

    const senderNumber = ((formData.get('senderNumber') as string) || '').replace(/[\s-]/g, '').trim();
    const transactionId = (formData.get('transactionId') as string)?.trim() || '';

    if (paymentMethod === 'MANUAL_BANK' && !transactionId && !proofFile) {
      showToast(
        language === 'en'
          ? 'Please enter your bank transfer reference or attach your transfer receipt.'
          : 'অনুগ্রহ করে ব্যাংক ট্রান্সফার রেফারেন্স বা রসিদ আপলোড করুন।',
        'error'
      );
      return;
    }

    if ((paymentMethod === 'bKash' || paymentMethod === 'Nagad') && (!senderNumber || !transactionId)) {
      showToast(
        language === 'en'
          ? `Please enter your ${paymentMethod} sender number and Transaction ID.`
          : `অনুগ্রহ করে ${paymentMethod} প্রেরক নম্বর এবং ট্রানজেকশন আইডি লিখুন।`,
        'error'
      );
      return;
    }

    setLoading(true);
    setProofUploadError(null);

    const formattedItems = checkoutItems.map((item: any) => ({
      ...item,
      price: getEffectiveProductPrice(item),
      quantity: Math.max(1, Number(item.quantity) || 1),
    }));

    const hasPendingProofUpload = Boolean(proofFile);

    try {
      const payload = {
        items: formattedItems.map((item: any) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
        delivery_area_id: selectedArea.id,
        shipping_name: fullName,
        shipping_email: trimmedEmail || user?.email || '',
        shipping_phone: trimmedPhone,
        shipping_address: trimmedAddress,
        shipping_city: trimmedCity,
        shipping_postal_code: trimmedPostal,
        payment_method: paymentMethod,
        coupon_code: appliedCoupon ? appliedCoupon.code : null,
        sender_number: senderNumber || null,
        bank_name: paymentMethod === 'MANUAL_BANK' ? bankName.trim() || null : null,
        sender_account: paymentMethod === 'MANUAL_BANK' ? senderAccount.trim() || null : null,
        transaction_id: transactionId || null,
        idempotency_key: idempotencyKeyRef.current,
        defer_cart_clear: hasPendingProofUpload,
      };

      const res = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const serverOrder = res?.data?.order || res?.data;
      const serverPayment = res?.data?.payment;
      const proofUploadToken = res?.data?.proof_upload_token;

      if (!serverOrder || (!serverOrder.id && !serverOrder.order_number)) {
        throw new Error('Unexpected response from order service.');
      }

      const finalOrderId = String(serverOrder.order_number || serverOrder.id);
      const targetPaymentId = String(serverPayment?.id || serverOrder.payment_id || '');

      const pendingSummary: PendingProofOrder = {
        orderId: finalOrderId,
        orderNumber: String(serverOrder.order_number || finalOrderId),
        paymentId: targetPaymentId,
        proofUploadToken,
        deliveryFee: Number(serverOrder.delivery_fee ?? shippingFee),
        discountAmount: Number(serverOrder.discount_amount ?? discountAmount),
        total: Number(serverOrder.total ?? checkoutTotal),
        paymentMethod,
        paymentStatus: serverOrder.payment_status || 'PENDING',
        gatewayConnected: Boolean(serverPayment?.gateway_connected),
        bankName: paymentMethod === 'MANUAL_BANK' ? bankName.trim() : '',
        senderAccount: paymentMethod === 'MANUAL_BANK' ? senderAccount.trim() : '',
        transactionId,
      };

      if (proofFile && targetPaymentId) {
        try {
          await uploadProofAndFinalize(pendingSummary, proofFile);
          return;
        } catch (proofErr: any) {
          console.error('Proof upload after checkout failed:', proofErr);
          setPendingProofOrder(pendingSummary);
          const errMsg =
            proofErr?.message ||
            (language === 'en'
              ? 'Payment proof upload failed. Your cart is preserved — please retry uploading your receipt.'
              : 'রসিদ আপলোড ব্যর্থ হয়েছে। আপনার কার্ট সংরক্ষিত আছে — অনুগ্রহ করে রসিদটি আবার আপলোড করুন।');
          setProofUploadError(errMsg);
          showToast(errMsg, 'error');
          return;
        }
      }

      if (!validDirectItem) {
        clearCart();
      }
      idempotencyKeyRef.current = generateIdempotencyKey();
      showToast(language === 'en' ? 'Order placed successfully!' : 'অর্ডার সফলভাবে সম্পন্ন হয়েছে!', 'success');
      onSuccess(finalOrderId, {
        orderNumber: pendingSummary.orderNumber,
        deliveryFee: pendingSummary.deliveryFee,
        discountAmount: pendingSummary.discountAmount,
        total: pendingSummary.total,
        paymentMethod,
        paymentStatus: pendingSummary.paymentStatus,
        gatewayConnected: pendingSummary.gatewayConnected,
      });
    } catch (error: any) {
      console.error('Order failed:', error);
      showToast(error?.message || (language === 'en' ? 'Failed to place order. Please try again.' : 'অর্ডার সম্পন্ন করতে ব্যর্থ হয়েছে।'), 'error');
    } finally {
      setLoading(false);
    }
  };

  if (!validDirectItem && cartLoading && checkoutItems.length === 0) {
    return (
      <div className={`min-h-[60vh] flex flex-col items-center justify-center gap-3 px-4 py-12 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
        <Loader2 size={28} className="animate-spin text-[#2563EB]" />
        <p className="text-sm font-semibold text-slate-600">
          {language === 'en' ? 'Loading your cart and order summary...' : 'আপনার কার্ট এবং অর্ডার সারাংশ লোড হচ্ছে...'}
        </p>
      </div>
    );
  }

  if (checkoutItems.length === 0) {
    return (
      <div className={`min-h-[60vh] flex items-center justify-center px-4 py-12 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
        <EmptyState
          icon={<Truck size={28} />}
          title={t('cart_empty')}
          actionLabel={t('back_to_shopping')}
          onAction={onBack}
        />
      </div>
    );
  }

  const getMethodIcon = (code: PaymentMethodCode) => {
    switch (code) {
      case 'COD':
        return <Truck size={20} />;
      case 'MANUAL_BANK':
        return <Building2 size={20} className="text-[#2563EB]" />;
      case 'bKash':
        return <Smartphone size={20} className="text-[#D12053]" />;
      case 'Nagad':
        return <Smartphone size={20} className="text-[#F7941D]" />;
      case 'SSLCommerz':
        return <Globe size={20} className="text-emerald-600" />;
      default:
        return <Truck size={20} />;
    }
  };

  return (
    <div className={`section-container py-8 sm:py-10 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <Button
        variant="outline"
        size="sm"
        onClick={onBack}
        leftIcon={<ChevronLeft size={16} />}
        className="mb-6"
      >
        {t('back_to_shopping')}
      </Button>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Form Section */}
        <div className="lg:col-span-7 space-y-8">
          <section className="card-surface p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5 pb-3.5 border-b border-slate-100">
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] flex items-center gap-2.5">
                <span className="w-1.5 h-5 bg-[#2563EB] rounded-full" />
                {t('customer_info')}
              </h2>
              {!user && (
                <Badge variant="primary" pill>
                  {language === 'en' ? 'Guest Checkout Available' : 'গেস্ট চেকআউট সুবিধা'}
                </Badge>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormInput
                label={t('first_name')}
                name="firstName"
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
              <FormInput
                label={`${t('last_name')} (${language === 'en' ? 'Optional' : 'ঐচ্ছিক'})`}
                name="lastName"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
              <FormInput
                label={t('phone_number')}
                name="phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX"
              />
              <FormInput
                label={language === 'en' ? 'Email (Optional)' : 'ইমেইল (ঐচ্ছিক)'}
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
          </section>

          <section className="card-surface p-5 sm:p-6">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] mb-5 pb-3.5 border-b border-slate-100 flex items-center gap-2.5">
              <span className="w-1.5 h-5 bg-[#2563EB] rounded-full" />
              {t('shipping_address')}
            </h2>
            <div className="space-y-4">
              <FormInput
                label={t('street_address')}
                name="address"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FormInput
                  label={t('city')}
                  name="city"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
                <FormInput
                  label={t('postal_code')}
                  name="postalCode"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                />
              </div>

              {areasLoading ? (
                <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-600 text-sm font-semibold">
                  <Loader2 size={18} className="animate-spin text-[#2563EB]" />
                  {language === 'en' ? 'Loading delivery areas...' : 'ডেলিভারি এলাকা লোড হচ্ছে...'}
                </div>
              ) : areasUnavailable ? (
                <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-red-800">
                        {language === 'en' ? 'Delivery areas unavailable, please try again' : 'ডেলিভারি এলাকা পাওয়া যায়নি, অনুগ্রহ করে আবার চেষ্টা করুন'}
                      </p>
                      {areasError && <p className="text-xs text-red-600 mt-0.5">{areasError}</p>}
                    </div>
                  </div>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={loadDeliveryAreas}
                    leftIcon={<RefreshCw size={14} />}
                  >
                    {language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
                  </Button>
                </div>
              ) : (
                <FormSelect
                  id="checkout-delivery-area"
                  label={t('delivery_area')}
                  required
                  value={selectedArea?.id || ''}
                  onChange={(e) => setSelectedArea(deliveryAreas.find((a) => a.id === e.target.value) || null)}
                >
                  <option value="">{t('select_area')}</option>
                  {deliveryAreas.map((area) => {
                    const areaCharge = roundCurrency(Number(area.shippingCharge ?? area.shipping_charge ?? 0));
                    return (
                      <option key={area.id} value={area.id}>
                        {language === 'en' ? area.name : (area.name_bn || area.name)} (
                        {areaCharge === 0 ? t('free') : formatCurrency(areaCharge)})
                      </option>
                    );
                  })}
                </FormSelect>
              )}

              {selectedArea && quoteLoading && (
                <div className="flex items-center gap-2 text-xs text-slate-600 font-semibold">
                  <Loader2 size={14} className="animate-spin text-[#2563EB]" />
                  {language === 'en' ? 'Fetching shipping fee...' : 'শিপিং চার্জ আনা হচ্ছে...'}
                </div>
              )}

              {selectedArea && quoteError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center justify-between gap-2 text-xs text-red-700">
                  <span className="font-semibold">{quoteError}</span>
                  <Button
                    type="button"
                    variant="danger"
                    size="sm"
                    onClick={() => fetchShippingQuote(selectedArea.id, checkoutItems)}
                    leftIcon={<RefreshCw size={13} />}
                  >
                    {language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
                  </Button>
                </div>
              )}

              {selectedArea && hasValidShippingQuote && !quoteLoading && (
                <p className="text-xs text-slate-500 font-medium">
                  {t('estimated_delivery')}:{' '}
                  {language === 'en'
                    ? (shippingQuote?.estimated_days || selectedArea.estimatedDays || 'Standard')
                    : (shippingQuote?.estimated_days_bn || shippingQuote?.estimated_days || selectedArea.estimatedDays_bn || selectedArea.estimatedDays || 'স্বাভাবিক')}
                  .{' '}
                  {isFreeShipping
                    ? (language === 'en' ? 'Free Shipping applied for this order.' : 'এই অর্ডারে ফ্রি ডেলিভারি প্রযোজ্য।')
                    : `${language === 'en' ? 'Shipping charge' : 'শিপিং চার্জ'}: ${formatCurrency(shippingFee)}`}
                </p>
              )}
            </div>
          </section>

          <section className="card-surface p-5 sm:p-6">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] mb-5 pb-3.5 border-b border-slate-100 flex items-center gap-2.5">
              <span className="w-1.5 h-5 bg-[#2563EB] rounded-full" />
              {t('payment_method')}
            </h2>

            {methodsLoading ? (
              <div className="flex items-center gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80 text-slate-600 text-sm font-semibold">
                <Loader2 size={18} className="animate-spin text-[#2563EB]" />
                {language === 'en' ? 'Loading payment methods...' : 'পেমেন্ট পদ্ধতি লোড হচ্ছে...'}
              </div>
            ) : methodsError ? (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs sm:text-sm font-bold text-red-800">
                      {language === 'en'
                        ? 'Payment unavailable'
                        : 'পেমেন্ট উপলব্ধ নয়'}
                    </p>
                    <p className="text-xs text-red-600 mt-0.5">{methodsError}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={loadPaymentMethods}
                  leftIcon={<RefreshCw size={14} />}
                >
                  {language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
                </Button>
              </div>
            ) : availableMethods.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm font-semibold text-amber-800">
                    {language === 'en'
                      ? 'No payment methods are currently enabled. Please try again or contact support.'
                      : 'বর্তমানে কোনো পেমেন্ট পদ্ধতি সক্রিয় নেই।'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={loadPaymentMethods}
                  leftIcon={<RefreshCw size={14} />}
                >
                  {language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
                {availableMethods.map((m) => (
                  <PaymentCard
                    key={m.code}
                    active={paymentMethod === m.code}
                    disabled={Boolean(pendingProofOrder)}
                    onClick={() => {
                      if (!pendingProofOrder) setPaymentMethod(m.code);
                    }}
                    icon={getMethodIcon(m.code)}
                    label={language === 'bn' && m.name_bn ? m.name_bn : m.name}
                    subLabel={
                      m.code === 'COD'
                        ? 'Offline'
                        : m.code === 'MANUAL_BANK'
                          ? 'Manual'
                          : m.gateway_connected
                            ? 'Gateway Live'
                            : 'Verification Pending'
                    }
                  />
                ))}
              </div>
            )}

            {/* Cash on Delivery Notice */}
            {paymentMethod === 'COD' && activeMethodConfig && (
              <div className="mt-4 bg-slate-50 border border-slate-200/80 p-4 rounded-xl text-xs text-slate-600 font-medium leading-relaxed">
                {activeMethodConfig.instructions ||
                  (language === 'en'
                    ? 'Pay cash upon delivery. Your order enters PENDING payment status until settled on delivery.'
                    : 'পণ্য ডেলিভারির সময় নগদ অর্থ প্রদান করুন।')}
              </div>
            )}

            {/* Manual Bank Transfer Form + Private Proof Upload */}
            {paymentMethod === 'MANUAL_BANK' && activeMethodConfig && (
              <div className="mt-4 bg-slate-50 border border-slate-200/80 p-4 sm:p-5 rounded-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                    <Building2 size={17} className="text-[#2563EB]" />
                    {language === 'en' ? 'Manual Bank Transfer Instructions' : 'ব্যাংক ট্রান্সফার নির্দেশিকা'}
                  </h4>
                  <Badge variant="warning">Admin Verification Required</Badge>
                </div>

                {activeMethodConfig.instructions && (
                  <p className="text-xs text-slate-600 leading-relaxed">{activeMethodConfig.instructions}</p>
                )}

                {activeMethodConfig.account_details_json && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white p-3.5 rounded-xl border border-slate-200/80 text-xs">
                    {activeMethodConfig.account_details_json.bankName && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Bank Name</span>
                        <span className="font-bold text-[#0F172A]">{activeMethodConfig.account_details_json.bankName}</span>
                      </div>
                    )}
                    {activeMethodConfig.account_details_json.accountName && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Account Title</span>
                        <span className="font-bold text-[#0F172A]">{activeMethodConfig.account_details_json.accountName}</span>
                      </div>
                    )}
                    {activeMethodConfig.account_details_json.accountNumber && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Account Number</span>
                        <span className="font-mono font-bold text-[#0F172A]">{activeMethodConfig.account_details_json.accountNumber}</span>
                      </div>
                    )}
                    {activeMethodConfig.account_details_json.routingNumber && (
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block">Routing / Branch</span>
                        <span className="font-mono font-bold text-[#0F172A]">
                          {activeMethodConfig.account_details_json.routingNumber} ({activeMethodConfig.account_details_json.branch || 'Main'})
                        </span>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <FormInput
                    label={language === 'en' ? 'Your Sending Bank Name' : 'প্রেরকের ব্যাংকের নাম'}
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. Dutch-Bangla Bank"
                  />
                  <FormInput
                    label={language === 'en' ? 'Sender Account / Last 4 Digits' : 'অ্যাকাউন্ট নম্বর'}
                    value={senderAccount}
                    onChange={(e) => setSenderAccount(e.target.value)}
                    placeholder="e.g. 1234-XXXX-5678"
                  />
                </div>

                <FormInput
                  label={language === 'en' ? 'Bank Transfer Reference / Slip No.' : 'ব্যাংক রেফারেন্স / স্লিপ নম্বর'}
                  name="transactionId"
                  placeholder="e.g. FT2611209876"
                />

                <div>
                  <span className="input-label block mb-1.5">
                    {language === 'en' ? 'Upload Deposit Slip / Receipt (Private, max 5MB)' : 'ব্যাংক স্লিপ / রসিদ আপলোড করুন'}
                  </span>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 bg-white border border-slate-200 rounded-xl p-2.5">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => proofInputRef.current?.click()}
                      leftIcon={<Upload size={14} />}
                    >
                      {proofFile ? 'Change File' : 'Select Receipt'}
                    </Button>
                    <input
                      ref={proofInputRef}
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf"
                      className="hidden"
                      onChange={handleProofChange}
                    />
                    <div className="flex-1 min-w-0 text-xs text-slate-600 truncate flex items-center gap-1.5">
                      {proofFile ? (
                        <>
                          <FileText size={14} className="text-[#2563EB] shrink-0" />
                          <span className="truncate font-semibold text-[#0F172A]">{proofFile.name}</span>
                        </>
                      ) : (
                        <span className="truncate">JPG, PNG, WebP or PDF</span>
                      )}
                    </div>
                    {proofFile && (
                      <IconButton
                        variant="ghost"
                        size="sm"
                        aria-label="Remove proof file"
                        onClick={() => {
                          setProofFile(null);
                          if (proofInputRef.current) proofInputRef.current.value = '';
                        }}
                        className="w-7 h-7 text-slate-400 hover:text-red-600"
                      >
                        <X size={15} />
                      </IconButton>
                    )}
                  </div>
                </div>

                {pendingProofOrder && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle size={17} className="text-red-600 shrink-0 mt-0.5" />
                      <div className="text-xs text-red-800 space-y-1">
                        <p className="font-bold">
                          {language === 'en'
                            ? `Order ${pendingProofOrder.orderNumber} created — payment receipt upload pending`
                            : `অর্ডার ${pendingProofOrder.orderNumber} তৈরি হয়েছে — পেমেন্ট রসিদ আপলোড বাকি`}
                        </p>
                        <p>
                          {proofUploadError ||
                            (language === 'en'
                              ? 'Your cart items remain preserved. Retry uploading your receipt below without creating a duplicate order.'
                              : 'আপনার কার্ট সংরক্ষিত আছে। নতুন অর্ডার তৈরি না করে নিচে আবার রসিদ আপলোড করুন।')}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      loading={loading}
                      onClick={handleRetryProofUpload}
                      leftIcon={<RefreshCw size={14} />}
                    >
                      {language === 'en' ? 'Retry Proof Upload' : 'রসিদ আবার আপলোড করুন'}
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Mobile Wallet Adapters (bKash / Nagad) */}
            {(paymentMethod === 'bKash' || paymentMethod === 'Nagad') && activeMethodConfig && (
              <div className="mt-4 bg-slate-50 border border-slate-200/80 p-4 sm:p-5 rounded-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${paymentMethod === 'bKash' ? 'bg-[#D12053]' : 'bg-[#F7941D]'}`} />
                    {language === 'en' ? `${paymentMethod} Verification` : `${paymentMethod} পেমেন্ট নির্দেশিকা`}
                  </h4>
                  <Badge variant={activeMethodConfig.gateway_connected ? 'success' : 'warning'}>
                    {activeMethodConfig.gateway_connected ? 'Gateway Active' : 'Manual Verification'}
                  </Badge>
                </div>

                {!activeMethodConfig.gateway_connected && (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-amber-200 text-xs text-slate-700">
                    <Info size={15} className="text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Automated {paymentMethod} gateway API is not connected yet. Your order will remain in <strong>PENDING</strong> status until verified by an administrator.
                    </span>
                  </div>
                )}

                {(() => {
                  const details = activeMethodConfig.account_details_json || {};
                  const acctNum = String(details.walletNumber || details.accountNumber || '').trim();
                  if (!acctNum) {
                    return (
                      <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                        <AlertCircle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                        <span>
                          {language === 'en'
                            ? `${paymentMethod} receiving account number is not configured yet. Please contact support or select another payment method.`
                            : `${paymentMethod} অ্যাকাউন্ট নম্বর এখনো কনফিগার করা হয়নি।`}
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200/80">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-slate-400 block tracking-wider">
                          {paymentMethod} {details.accountType ? `(${details.accountType})` : 'Account'}
                        </span>
                        <span className="text-base font-extrabold text-[#0F172A] tracking-wider font-mono tabular-nums">
                          {acctNum}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        leftIcon={<Copy size={13} />}
                        onClick={() => {
                          navigator.clipboard.writeText(String(acctNum).replace(/[^0-9]/g, ''));
                          showToast(`${paymentMethod} number copied!`, 'success');
                        }}
                      >
                        {t('copy')}
                      </Button>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <FormInput
                    label={language === 'en' ? `Your ${paymentMethod} Sender Number` : `আপনার ${paymentMethod} প্রেরক নম্বর`}
                    name="senderNumber"
                    required
                    placeholder="e.g. 017XXXXXXXX"
                  />
                  <FormInput
                    label={language === 'en' ? 'Transaction ID (TrxID)' : 'ট্রানজেকশন আইডি (TrxID)'}
                    name="transactionId"
                    required
                    placeholder="e.g. 9J2K4LM8"
                  />
                </div>
              </div>
            )}

            {/* SSLCommerz Disconnected Gateway Notice */}
            {paymentMethod === 'SSLCommerz' && activeMethodConfig && (
              <div className="mt-4 bg-slate-50 border border-slate-200/80 p-4 sm:p-5 rounded-2xl space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-bold text-[#0F172A] flex items-center gap-2">
                    <Globe size={17} className="text-emerald-600" />
                    SSLCommerz Online Payment Adapter
                  </h4>
                  <Badge variant="warning">Gateway Not Connected Yet</Badge>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {activeMethodConfig.instructions ||
                    'SSLCommerz gateway credentials are not integrated yet. Placing an order with SSLCommerz creates the order cleanly with PENDING payment status until online gateway integration is enabled or verified manually.'}
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Sidebar Section */}
        <div className="lg:col-span-5">
          <div className="card-surface p-5 sm:p-6 lg:sticky lg:top-28">
            <h3 className="font-display text-lg sm:text-xl font-bold text-[#0F172A] mb-5 pb-3 border-b border-slate-100">
              {t('order_summary')}
            </h3>

            <div className="space-y-3.5 mb-5 max-h-[260px] overflow-y-auto pr-1 custom-scrollbar">
              {checkoutItems.map((item: any, index: number) => {
                const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
                const unitPrice = getEffectiveProductPrice(item);
                const lineTotal = roundCurrency(unitPrice * qty);
                const variantLabel = item.selectedVariant || item.variant || item.unitValue;
                return (
                  <div key={item.id || `item-${index}`} className="flex items-center gap-3">
                    <div className="w-14 h-14 bg-slate-50 border border-slate-100 rounded-xl flex items-center justify-center shrink-0 overflow-hidden p-1.5">
                      <SafeImage
                        src={item.image || item.primary_image_url}
                        alt={item.name || 'Product'}
                        loading="lazy"
                        className="w-full h-full object-contain"
                        fallbackClassName="w-full h-full rounded-lg"
                        fallbackIconSize={18}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs sm:text-sm font-bold text-[#0F172A] line-clamp-1">
                        {language === 'bn' && item.name_bn ? item.name_bn : item.name}
                      </h4>
                      {variantLabel && (
                        <p className="text-[11px] text-slate-400 font-semibold truncate">
                          {variantLabel}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 font-medium tabular-nums">
                        {qty} × {formatCurrency(unitPrice)}
                      </p>
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-[#0F172A] tabular-nums shrink-0">
                      {formatCurrency(lineTotal)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Coupon Code Box */}
            <div className="mb-5 pt-4 border-t border-slate-100">
              <label
                htmlFor="checkout-coupon-code"
                className="input-label flex items-center gap-1.5 mb-2"
              >
                <Tag size={12} />
                {language === 'en' ? 'Have a Promo Coupon?' : 'প্রোমো কুপন কোড আছে?'}
              </label>
              {appliedCoupon ? (
                <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                  <div>
                    <span className="font-mono font-bold text-xs text-emerald-700">{appliedCoupon.code}</span>
                    <span className="text-xs text-emerald-600 font-semibold ml-2 tabular-nums">
                      (-{formatCurrency(discountAmount)})
                    </span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={handleRemoveCoupon}
                    leftIcon={<X size={13} />}
                    className="h-7 px-2 text-slate-600 hover:text-red-600"
                  >
                    {language === 'en' ? 'Remove' : 'মুছুন'}
                  </Button>
                </div>
              ) : (
                <div className="flex items-start gap-2">
                  <FormInput
                    id="checkout-coupon-code"
                    type="text"
                    value={couponInput}
                    onChange={(e) => {
                      setCouponInput(e.target.value.toUpperCase());
                      if (couponError) setCouponError(null);
                    }}
                    placeholder="ALPHA100"
                    className="uppercase font-bold"
                    containerClassName="flex-1"
                  />
                  <Button
                    variant="secondary"
                    size="md"
                    loading={couponLoading}
                    onClick={handleApplyCoupon}
                  >
                    {language === 'en' ? 'Apply' : 'প্রয়োগ'}
                  </Button>
                </div>
              )}
              {couponError && <p className="text-xs font-semibold text-red-600 mt-1.5">{couponError}</p>}
            </div>

            <div className="space-y-2.5 py-4 border-y border-slate-100 text-xs sm:text-sm">
              <div className="flex justify-between font-medium text-slate-600">
                <span>{t('subtotal')}</span>
                <span className="font-bold text-[#0F172A] tabular-nums">{formatCurrency(subTotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between font-semibold text-emerald-600">
                  <span>{language === 'en' ? `Discount (${appliedCoupon?.code})` : `ছাড় (${appliedCoupon?.code})`}</span>
                  <span className="tabular-nums">-{formatCurrency(discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-medium text-slate-600 items-center">
                <span>{t('shipping')}</span>
                {!selectedArea ? (
                  <Badge variant="warning">{t('select_area')}</Badge>
                ) : quoteLoading ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                    <Loader2 size={13} className="animate-spin text-[#2563EB]" />
                    {language === 'en' ? 'Calculating...' : 'হিসাব হচ্ছে...'}
                  </span>
                ) : quoteError ? (
                  <Badge variant="danger">{language === 'en' ? 'Unavailable' : 'অপ্রাপ্য'}</Badge>
                ) : isFreeShipping ? (
                  <span className="text-emerald-600 font-bold tabular-nums">{t('free')}</span>
                ) : (
                  <span className="text-[#0F172A] font-bold tabular-nums">{formatCurrency(shippingFee)}</span>
                )}
              </div>
              <div className="flex justify-between text-base sm:text-lg font-extrabold text-[#0F172A] pt-2 border-t border-slate-100">
                <span>{t('total_amount')}</span>
                <span className="text-[#2563EB] tabular-nums">
                  {hasValidShippingQuote
                    ? formatCurrency(checkoutTotal)
                    : formatCurrency(roundCurrency(Math.max(0, subTotal - discountAmount)))}
                </span>
              </div>
              {!selectedArea && !areasUnavailable && (
                <p className="text-[11px] text-amber-700 font-semibold text-right">
                  * {language === 'en' ? 'Select a delivery area to calculate shipping & total' : 'শিপিং ও মোট মূল্য দেখতে ডেলিভারি এলাকা নির্বাচন করুন'}
                </p>
              )}
            </div>

            {pendingProofOrder && (
              <div className="mt-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <p className="font-bold">
                  {language === 'en'
                    ? `Pending Proof Upload for ${pendingProofOrder.orderNumber}`
                    : `${pendingProofOrder.orderNumber} এর রসিদ আপলোড অপেক্ষমাণ`}
                </p>
                <p className="mt-0.5 text-amber-800">
                  {language === 'en'
                    ? 'Clicking below retries uploading your proof without creating a duplicate order.'
                    : 'নিচে ক্লিক করলে নতুন অর্ডার ছাড়াই রসিদ আপলোড পুনরায় চেষ্টা করা হবে।'}
                </p>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              disabled={placeOrderDisabled}
              rightIcon={pendingProofOrder ? <RefreshCw size={18} /> : <ArrowRight size={18} />}
              className="mt-5"
            >
              {pendingProofOrder
                ? language === 'en'
                  ? 'Retry Proof Upload'
                  : 'রসিদ আবার আপলোড করুন'
                : t('place_order')}
            </Button>

            <div className="mt-4 flex items-center justify-center gap-2 text-slate-400">
              <ShieldCheck size={15} />
              <span className="text-[11px] font-bold uppercase tracking-wider">{t('secure_checkout')}</span>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}

function PaymentCard({ active, disabled, onClick, icon, label, subLabel }: any) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`p-3.5 rounded-2xl border-2 flex flex-col items-center text-center gap-1.5 transition-all relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      } ${
        active
          ? 'border-[#2563EB] bg-blue-50/70 text-[#0F172A]'
          : 'border-slate-200 hover:border-slate-300 bg-white text-slate-600'
      }`}
    >
      <div className={active ? 'text-[#2563EB]' : 'text-slate-500'}>{icon}</div>
      <span className="text-[11px] font-bold leading-tight">{label}</span>
      {subLabel && <span className="text-[10px] font-medium text-slate-400">{subLabel}</span>}
      {active && (
        <div className="absolute top-2 right-2">
          <CheckCircle2 size={14} className="text-[#2563EB] fill-white" />
        </div>
      )}
    </button>
  );
}
