import { useState, useEffect, useCallback, useRef, ChangeEvent } from 'react';
import { useAuth } from '@/context/AuthContext';
import { Order } from '@/types';
import { motion, AnimatePresence } from 'motion/react';
import { ProfessionalInvoice } from '@/components/common/ProfessionalInvoice';
import { useLanguage } from '@/context/LanguageContext';
import { useLogo } from '@/context/LogoContext';
import { useToast } from '@/context/ToastContext';
import { Printer, Download, X, Package, ChevronRight, Receipt, Loader2, Upload, Eye, CreditCard } from 'lucide-react';
import { formatCurrency } from '@/utils/currency';
import { apiFetch, fetchProtectedBlob } from '@/lib/apiClient';
import { mapOrder } from '@/lib/mappers';
import { Button, IconButton, Badge, FormInput, Modal, Pagination, EmptyState } from '@/components/ui';

interface OrdersProps {
  onBrowseProducts?: () => void;
}

export default function Orders({ onBrowseProducts }: OrdersProps) {
  const { language } = useLanguage();
  const { logoSettings, desktopLogoUrl, brandName } = useLogo();
  const { showToast } = useToast();
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [uploadingProof, setUploadingProof] = useState(false);
  const [proofTrxInput, setProofTrxInput] = useState('');
  const [proofBankInput, setProofBankInput] = useState('');
  const [proofPreview, setProofPreview] = useState<{ url: string; contentType: string; filename: string } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const invoiceRef = useRef<any>(null);

  const fetchOrders = useCallback(async () => {
    if (!user) {
      setOrders([]);
      setTotalPages(1);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/orders?page=${page}&limit=20`);
      if (res?.success && Array.isArray(res.data)) {
        const mapped = res.data.map(mapOrder);
        setOrders(mapped);
        setSelectedOrder((prev) => (prev ? mapped.find((o: Order) => o.id === prev.id) || prev : null));
        setTotalPages(Math.max(1, Number(res.meta?.totalPages) || 1));
      } else {
        throw new Error(res?.error?.message || 'Failed to load orders');
      }
    } catch (err: any) {
      console.error('Failed to fetch orders:', err);
      setOrders([]);
      setError(err?.message || 'Failed to load your orders. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user, page]);

  useEffect(() => {
    if (authLoading) return;
    fetchOrders();
  }, [authLoading, fetchOrders]);

  useEffect(() => {
    return () => {
      if (proofPreview?.url) URL.revokeObjectURL(proofPreview.url);
    };
  }, [proofPreview]);

  useEffect(() => {
    if (selectedOrder) {
      setProofTrxInput(selectedOrder.paymentDetails?.transactionId || '');
      setProofBankInput(selectedOrder.paymentDetails?.bankName || '');
    }
  }, [selectedOrder?.id]);

  useEffect(() => {
    if (!selectedOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !proofPreview) {
        setSelectedOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder, proofPreview]);

  const handleUploadProof = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedOrder) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Proof file must not exceed 5 MB.', 'error');
      e.target.value = '';
      return;
    }
    const targetPayId = selectedOrder.paymentId || selectedOrder.id;
    setUploadingProof(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (proofTrxInput.trim()) fd.append('trx_id', proofTrxInput.trim());
      if (proofBankInput.trim()) fd.append('bank_name', proofBankInput.trim());
      await apiFetch(`/api/payments/${targetPayId}/proof`, {
        method: 'POST',
        body: fd,
      });
      showToast('Payment proof uploaded securely for admin review.', 'success');
      await fetchOrders();
    } catch (err: any) {
      showToast(err?.message || 'Failed to upload proof.', 'error');
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleOpenProofPreview = async (order: Order) => {
    const targetPayId = order.paymentId || order.id;
    setLoadingPreview(true);
    try {
      if (proofPreview?.url) URL.revokeObjectURL(proofPreview.url);
      const res = await fetchProtectedBlob(`/api/payments/${targetPayId}/proof`);
      const objectUrl = URL.createObjectURL(res.blob);
      setProofPreview({ url: objectUrl, contentType: res.contentType, filename: res.filename });
    } catch (err: any) {
      showToast(err?.message || 'Unable to load payment proof.', 'error');
    } finally {
      setLoadingPreview(false);
    }
  };

  const getOrderBadgeVariant = (status: string) => {
    switch (status) {
      case 'Pending':
        return 'warning' as const;
      case 'Confirmed':
        return 'info' as const;
      case 'Processing':
      case 'Shipped':
        return 'primary' as const;
      case 'Delivered':
        return 'success' as const;
      case 'Cancelled':
        return 'danger' as const;
      default:
        return 'neutral' as const;
    }
  };

  const getPaymentBadgeVariant = (status: string) => {
    switch (String(status || '').toUpperCase()) {
      case 'PAID':
        return 'success' as const;
      case 'PARTIALLY_REFUNDED':
      case 'REFUNDED':
        return 'info' as const;
      case 'FAILED':
      case 'CANCELLED':
        return 'danger' as const;
      default:
        return 'warning' as const;
    }
  };

  const closeProofPreview = () => {
    if (proofPreview?.url) URL.revokeObjectURL(proofPreview.url);
    setProofPreview(null);
  };

  return (
    <div className={`section-container py-8 sm:py-12 min-h-[60vh] ${language === 'bn' ? 'font-bn' : ''}`}>
      {loading ? (
        <div className="min-h-[360px] flex items-center justify-center">
          <Loader2 className="animate-spin text-[#2563EB] w-10 h-10" />
        </div>
      ) : (
        <div className="space-y-8">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-extrabold text-[#0F172A] tracking-tight mb-1">
                {language === 'en' ? 'My ' : 'আমার '}
                <span className="text-[#2563EB]">{language === 'en' ? 'Orders' : 'অর্ডারসমূহ'}</span>
              </h1>
              <p className="text-slate-500 text-xs sm:text-sm font-medium">
                {language === 'en' ? 'Track orders, inspect invoices, and manage payment receipts.' : 'আপনার অর্ডার ট্র্যাক করুন এবং ডিজিটাল ইনভয়েস দেখুন।'}
              </p>
            </div>
          </div>

          {error ? (
            <EmptyState
              tone="error"
              title={error}
              actionLabel={language === 'en' ? 'Retry' : 'আবার চেষ্টা করুন'}
              onAction={fetchOrders}
            />
          ) : orders.length === 0 ? (
            <EmptyState
              icon={<Package size={28} />}
              title={language === 'en' ? 'No orders found' : 'কোনো অর্ডার পাওয়া যায়নি'}
              description={
                language === 'en'
                  ? "You haven't placed any orders yet. Explore our genuine laptops, PC components, and accessories to start shopping!"
                  : 'আপনি এখনো কোনো অর্ডার করেননি। আমাদের ল্যাপটপ, পিসি ও এক্সেসরিজ দেখুন!'
              }
              actionLabel={onBrowseProducts ? (language === 'en' ? 'Browse Tech Gear' : 'পণ্য দেখুন') : undefined}
              onAction={onBrowseProducts}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {orders.map((order) => (
                <motion.div
                  key={order.id}
                  role="button"
                  tabIndex={0}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  onClick={() => setSelectedOrder(order)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedOrder(order);
                    }
                  }}
                  className={`card-surface p-4 sm:p-6 hover:border-[#2563EB]/40 hover:shadow-md transition-all cursor-pointer group flex flex-col md:flex-row items-start md:items-center gap-4 sm:gap-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 ${
                    selectedOrder?.id === order.id ? 'ring-2 ring-[#2563EB]/30 border-[#2563EB]' : ''
                  }`}
                >
                  <div className="w-12 h-12 sm:w-14 sm:h-14 bg-slate-50 border border-slate-100 rounded-2xl flex items-center justify-center text-slate-400 group-hover:text-[#2563EB] group-hover:bg-blue-50/60 transition-colors shrink-0">
                    <Receipt size={24} />
                  </div>

                  <div className="flex-1 min-w-0 w-full">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight font-mono tabular-nums">
                        #{(order.orderNumber ? order.orderNumber : (order.id || '').slice(-8)).toUpperCase()}
                      </span>
                      <Badge variant={getOrderBadgeVariant(order.status)} pill>
                        {order.status}
                      </Badge>
                      <Badge variant={getPaymentBadgeVariant(order.paymentStatus || 'PENDING')} pill>
                        {order.paymentMethod} • {order.paymentStatus || 'PENDING'}
                      </Badge>
                    </div>
                    <p className="text-slate-500 text-xs font-semibold tabular-nums">
                      {new Date(order.createdAt || Date.now()).toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                      })}{' '}
                      • {(order.items || []).length} {(order.items || []).length === 1 ? 'Item' : 'Items'}
                    </p>
                  </div>

                  <div className="flex items-center gap-4 sm:gap-6 w-full md:w-auto pt-3 md:pt-0 border-t md:border-t-0 border-slate-100 justify-between md:justify-end">
                    <div className="flex flex-col items-start md:items-end">
                      <span className="text-[11px] uppercase font-bold text-slate-400 tracking-wider">Order Total</span>
                      <span className="text-xl sm:text-2xl font-extrabold text-[#2563EB] tracking-tight tabular-nums">
                        {formatCurrency(order.total)}
                      </span>
                    </div>
                    <div className="w-10 h-10 bg-slate-100 rounded-xl flex items-center justify-center text-slate-500 group-hover:bg-[#2563EB] group-hover:text-white transition-all shrink-0">
                      <ChevronRight size={20} className="group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                </motion.div>
              ))}

              <Pagination
                currentPage={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      )}

      {/* Order Detail Modal */}
      <AnimatePresence>
        {selectedOrder && (
          <motion.div
            key="order-modal-overlay"
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedOrder(null)}
            className="fixed inset-0 z-[600] flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto bg-slate-900/60 backdrop-blur-xs"
          >
            <motion.div
              key="order-modal-content"
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-5xl rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl flex flex-col overflow-hidden max-h-[94vh] my-auto"
            >
              <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 bg-[#2563EB] rounded-xl flex items-center justify-center text-white shrink-0">
                    <Receipt size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] truncate">
                      {language === 'en' ? 'Digital Invoice & Payment' : 'ডিজিটাল ইনভয়েস ও পেমেন্ট'}
                    </h3>
                    <p className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider truncate">
                      #{(selectedOrder.orderNumber || selectedOrder.id || '').toUpperCase()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-auto">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => invoiceRef.current?.handleDownload()}
                    leftIcon={<Download size={15} />}
                  >
                    <span className="hidden sm:inline">{language === 'en' ? 'Download PDF' : 'ডাউনলোড'}</span>
                    <span className="sm:hidden">PDF</span>
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => invoiceRef.current?.handlePrint()}
                    leftIcon={<Printer size={15} />}
                  >
                    <span className="hidden sm:inline">{language === 'en' ? 'Print' : 'প্রিন্ট'}</span>
                  </Button>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label="Close invoice"
                    onClick={() => setSelectedOrder(null)}
                  >
                    <X size={20} />
                  </IconButton>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-50/50 space-y-5 custom-scrollbar">
                {/* Payment Summary & Proof Section */}
                <div className="max-w-[210mm] mx-auto bg-white border border-slate-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <CreditCard size={18} className="text-[#2563EB]" />
                      <span className="text-sm font-bold text-[#0F172A]">
                        Payment Method: {selectedOrder.paymentMethod}
                      </span>
                      <Badge variant={getPaymentBadgeVariant(selectedOrder.paymentStatus || 'PENDING')}>
                        {selectedOrder.paymentStatus || 'PENDING'}
                      </Badge>
                    </div>

                    {selectedOrder.paymentDetails?.hasProof && (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={loadingPreview}
                        onClick={() => handleOpenProofPreview(selectedOrder)}
                        leftIcon={<Eye size={14} />}
                      >
                        View Uploaded Receipt
                      </Button>
                    )}
                  </div>

                  {selectedOrder.paymentDetails &&
                    (selectedOrder.paymentDetails.transactionId ||
                      selectedOrder.paymentDetails.bankName ||
                      selectedOrder.paymentDetails.senderNumber) && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                        {selectedOrder.paymentDetails.bankName && (
                          <div>
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Bank Name</span>
                            <span className="font-bold text-slate-800">{selectedOrder.paymentDetails.bankName}</span>
                          </div>
                        )}
                        {selectedOrder.paymentDetails.senderNumber && (
                          <div>
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Sender Number</span>
                            <span className="font-mono font-bold text-slate-800">{selectedOrder.paymentDetails.senderNumber}</span>
                          </div>
                        )}
                        {selectedOrder.paymentDetails.transactionId && (
                          <div>
                            <span className="text-[10px] uppercase font-bold text-slate-400 block">Reference / TrxID</span>
                            <span className="font-mono font-bold text-slate-800">{selectedOrder.paymentDetails.transactionId}</span>
                          </div>
                        )}
                      </div>
                    )}

                  {selectedOrder.paymentMethod !== 'COD' &&
                    ['PENDING', 'FAILED'].includes(String(selectedOrder.paymentStatus || 'PENDING').toUpperCase()) && (
                      <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                        <FormInput
                          controlSize="sm"
                          value={proofBankInput}
                          onChange={(e) => setProofBankInput(e.target.value)}
                          placeholder="Bank / Wallet Name (optional)"
                          containerClassName="flex-1"
                        />
                        <FormInput
                          controlSize="sm"
                          value={proofTrxInput}
                          onChange={(e) => setProofTrxInput(e.target.value)}
                          placeholder="Reference / TrxID"
                          className="font-mono"
                          containerClassName="flex-1"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={uploadingProof}
                          loadingText="Uploading..."
                          onClick={() => fileInputRef.current?.click()}
                          leftIcon={<Upload size={14} />}
                        >
                          Attach Payment Proof
                        </Button>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          className="hidden"
                          onChange={handleUploadProof}
                        />
                      </div>
                    )}
                </div>

                <div className="max-w-[210mm] mx-auto overflow-x-auto">
                  <ProfessionalInvoice
                    ref={invoiceRef}
                    order={selectedOrder}
                    companyInfo={{
                      name: brandName.toUpperCase(),
                      logo_url: desktopLogoUrl,
                      address:
                        logoSettings?.office_address ||
                        logoSettings?.address ||
                        'Khandokar Samiruddin Market, Madani Avenue, 100 Feet, Vatara, Dhaka-1212',
                      phone: logoSettings?.phone_number || logoSettings?.phone || '01996321472',
                      email: logoSettings?.support_email || logoSettings?.email || 'alphatechaaj@gmail.com',
                    }}
                    language={language as any}
                  />
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Private Proof Preview Modal */}
      <Modal
        open={Boolean(proofPreview)}
        onClose={closeProofPreview}
        title={proofPreview?.filename || 'Payment Receipt'}
        size="2xl"
        zIndexClass="z-[700]"
      >
        {proofPreview && (
          <div className="bg-slate-50 rounded-xl p-3 flex items-center justify-center border border-slate-100">
            {proofPreview.contentType.includes('pdf') ? (
              <iframe
                src={proofPreview.url}
                title={proofPreview.filename}
                className="w-full h-[65vh] rounded-lg border border-slate-200"
              />
            ) : (
              <img
                src={proofPreview.url}
                alt={proofPreview.filename}
                className="max-w-full max-h-[65vh] object-contain rounded-lg"
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
