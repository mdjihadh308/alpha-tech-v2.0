import { useState, useEffect, useCallback, FormEvent, ReactNode } from 'react';
import {
  CreditCard,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Eye,
  FileText,
  RotateCcw,
  ShieldCheck,
  AlertCircle,
  Clock,
  SlidersHorizontal,
  History,
  X,
  Building2,
  Smartphone,
  Banknote,
  Globe,
  Save,
} from 'lucide-react';
import { apiFetch, fetchProtectedBlob } from '@/lib/apiClient';
import { useToast } from '@/context/ToastContext';
import {
  Button,
  IconButton,
  Badge,
  FormInput,
  FormSelect,
  FormTextarea,
  FormCheckbox,
  Modal,
  Pagination,
  EmptyState,
} from '@/components/ui';
import type { BadgeVariant } from '@/components/ui';
import type {
  PaymentAuditLogRecord,
  PaymentKpis,
  PaymentMethodCode,
  PaymentMethodConfig,
  PaymentRecord,
  PaymentRefundRecord,
  PaymentStatus,
  PaymentTransactionRecord,
} from '@/types';

type SubTab = 'transactions' | 'pending' | 'methods' | 'audit';

const ALL_STATUSES: PaymentStatus[] = [
  'PENDING',
  'PROCESSING',
  'PAID',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
];

const ALL_METHODS: PaymentMethodCode[] = ['COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz'];

const STATUS_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  PENDING: ['PROCESSING', 'PAID', 'FAILED', 'CANCELLED'],
  PROCESSING: ['PAID', 'FAILED', 'CANCELLED'],
  PAID: [],
  PARTIALLY_REFUNDED: [],
  FAILED: ['PENDING', 'CANCELLED'],
  CANCELLED: [],
  REFUNDED: [],
};

const EMPTY_KPIS: PaymentKpis = {
  totalPayments: 0,
  totalVolume: 0,
  paidPayments: 0,
  netPaidVolume: 0,
  pendingPayments: 0,
  pendingVolume: 0,
  failedPayments: 0,
  refundedCount: 0,
  refundedVolume: 0,
};

function formatCurrency(val: number | undefined | null) {
  return `৳${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadgeVariant(status: string): BadgeVariant {
  switch (String(status || '').toUpperCase()) {
    case 'PAID':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'PROCESSING':
      return 'primary';
    case 'FAILED':
    case 'CANCELLED':
      return 'danger';
    case 'REFUNDED':
    case 'PARTIALLY_REFUNDED':
      return 'neutral';
    default:
      return 'neutral';
  }
}

function methodIcon(code: PaymentMethodCode) {
  if (code === 'COD') return <Banknote size={16} className="text-emerald-600" />;
  if (code === 'MANUAL_BANK') return <Building2 size={16} className="text-blue-600" />;
  if (code === 'SSLCommerz') return <Globe size={16} className="text-indigo-600" />;
  return <Smartphone size={16} className="text-pink-600" />;
}

function gatewayModeLabel(mode: string, connected: boolean) {
  if (mode === 'offline') return 'Offline / Courier Collection';
  if (mode === 'manual') return 'Manual Bank Verification';
  if (connected) return 'Gateway Connected';
  return 'Disconnected (Future Gateway Integration)';
}

export function PaymentManagement() {
  const { showToast } = useToast();

  const [subTab, setSubTab] = useState<SubTab>('transactions');
  const [kpis, setKpis] = useState<PaymentKpis>(EMPTY_KPIS);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  // Payment Methods
  const [methods, setMethods] = useState<PaymentMethodConfig[]>([]);
  const [loadingMethods, setLoadingMethods] = useState(false);
  const [editingMethod, setEditingMethod] = useState<PaymentMethodConfig | null>(null);
  const [savingMethodCode, setSavingMethodCode] = useState<string | null>(null);

  // Audit Logs
  const [auditLogs, setAuditLogs] = useState<PaymentAuditLogRecord[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Detail Drawer State
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailPayment, setDetailPayment] = useState<PaymentRecord | null>(null);
  const [detailTransactions, setDetailTransactions] = useState<PaymentTransactionRecord[]>([]);
  const [detailRefunds, setDetailRefunds] = useState<PaymentRefundRecord[]>([]);
  const [detailAuditLogs, setDetailAuditLogs] = useState<PaymentAuditLogRecord[]>([]);

  // Private Proof Viewer inside Drawer
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [proofMime, setProofMime] = useState<string | null>(null);
  const [proofLoading, setProofLoading] = useState(false);

  // Drawer Action Forms
  const [actionBusy, setActionBusy] = useState(false);
  const [reviewReason, setReviewReason] = useState('');
  const [reviewTrxId, setReviewTrxId] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRef, setRefundRef] = useState('');
  const [nextStatus, setNextStatus] = useState<PaymentStatus | ''>('');
  const [statusReason, setStatusReason] = useState('');

  const revokeProofUrl = useCallback(() => {
    setProofUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setProofMime(null);
  }, []);

  useEffect(() => {
    return () => {
      if (proofUrl) URL.revokeObjectURL(proofUrl);
    };
  }, [proofUrl]);

  const fetchPayments = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '25');
      const effectiveStatus = subTab === 'pending' ? 'PENDING' : statusFilter;
      if (effectiveStatus && effectiveStatus !== 'ALL') params.set('status', effectiveStatus);
      if (methodFilter && methodFilter !== 'ALL') params.set('method', methodFilter);
      if (search.trim()) params.set('search', search.trim());
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);

      const res = await apiFetch(`/api/admin/payments?${params.toString()}`);
      const payload = res?.data;
      setKpis(payload?.kpis || EMPTY_KPIS);
      setPayments(Array.isArray(payload?.items) ? payload.items : []);
      setMeta(payload?.meta || { page: 1, limit: 25, total: 0, totalPages: 1 });
    } catch (err: any) {
      setListError(err?.message || 'Unable to load payment records.');
    } finally {
      setLoadingList(false);
    }
  }, [page, subTab, statusFilter, methodFilter, search, dateFrom, dateTo]);

  const fetchMethods = useCallback(async () => {
    setLoadingMethods(true);
    try {
      const res = await apiFetch('/api/admin/payment-methods');
      setMethods(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load payment methods', 'error');
    } finally {
      setLoadingMethods(false);
    }
  }, [showToast]);

  const fetchGlobalAuditLogs = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const res = await apiFetch('/api/admin/payments/audit-logs?limit=100');
      setAuditLogs(Array.isArray(res?.data) ? res.data : []);
    } catch (err: any) {
      showToast(err?.message || 'Failed to load payment audit logs', 'error');
    } finally {
      setLoadingAudit(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (subTab === 'transactions' || subTab === 'pending') {
      fetchPayments();
    } else if (subTab === 'methods') {
      fetchMethods();
    } else if (subTab === 'audit') {
      fetchGlobalAuditLogs();
    }
  }, [subTab, fetchPayments, fetchMethods, fetchGlobalAuditLogs]);

  const openDetail = useCallback(
    async (paymentId: string) => {
      setSelectedId(paymentId);
      setDetailLoading(true);
      revokeProofUrl();
      setReviewReason('');
      setRefundAmount('');
      setRefundReason('');
      setRefundRef('');
      setStatusReason('');
      setNextStatus('');

      try {
        const res = await apiFetch(`/api/admin/payments/${paymentId}`);
        const d = res?.data;
        const p: PaymentRecord | null = d?.payment || null;
        setDetailPayment(p);
        setReviewTrxId(p?.trx_id || '');
        setDetailTransactions(Array.isArray(d?.transactions) ? d.transactions : []);
        setDetailRefunds(Array.isArray(d?.refunds) ? d.refunds : []);
        setDetailAuditLogs(Array.isArray(d?.auditLogs) ? d.auditLogs : []);
      } catch (err: any) {
        showToast(err?.message || 'Failed to load payment details', 'error');
        setSelectedId(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [revokeProofUrl, showToast]
  );

  const closeDetail = () => {
    revokeProofUrl();
    setSelectedId(null);
    setDetailPayment(null);
  };

  const handleLoadProof = async (paymentId: string) => {
    setProofLoading(true);
    try {
      const { blob, contentType } = await fetchProtectedBlob(`/api/payments/${paymentId}/proof`);
      revokeProofUrl();
      setProofMime(contentType || blob.type || 'application/octet-stream');
      setProofUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      showToast(err?.message || 'Could not load private payment proof', 'error');
    } finally {
      setProofLoading(false);
    }
  };

  const handleManualReview = async (action: 'approve' | 'reject') => {
    if (!detailPayment) return;
    if (reviewReason.trim().length < 3) {
      showToast('Please provide a clear review reason (minimum 3 characters).', 'error');
      return;
    }
    setActionBusy(true);
    try {
      await apiFetch(`/api/admin/payments/${detailPayment.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          reason: reviewReason.trim(),
          trx_id: reviewTrxId.trim() || undefined,
        }),
      });
      showToast(
        action === 'approve'
          ? 'Payment manually verified and marked PAID.'
          : 'Payment rejected and marked FAILED.',
        'success'
      );
      await Promise.all([openDetail(detailPayment.id), fetchPayments()]);
    } catch (err: any) {
      showToast(err?.message || 'Manual review action failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleVerifyAction = async (mode: 'manual' | 'gateway') => {
    if (!detailPayment) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/payments/${detailPayment.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          verification_mode: mode,
          manual_confirmed: mode === 'manual',
          trx_id: reviewTrxId.trim() || undefined,
          notes: reviewReason.trim() || (detailPayment.method === 'COD' ? 'Cash collected by courier & settled' : 'Admin manual settlement'),
        }),
      });
      showToast('Payment settled and marked PAID.', 'success');
      await Promise.all([openDetail(detailPayment.id), fetchPayments()]);
    } catch (err: any) {
      showToast(err?.message || 'Verification failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRefundSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailPayment) return;
    const amt = Number(refundAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid positive refund amount.', 'error');
      return;
    }
    if (amt > detailPayment.refundable_amount + 0.001) {
      showToast(`Refund exceeds refundable balance (${formatCurrency(detailPayment.refundable_amount)}).`, 'error');
      return;
    }
    if (refundReason.trim().length < 3) {
      showToast('Refund reason must be at least 3 characters.', 'error');
      return;
    }
    setActionBusy(true);
    try {
      await apiFetch(`/api/admin/payments/${detailPayment.id}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          amount: amt,
          reason: refundReason.trim(),
          refund_reference: refundRef.trim() || undefined,
        }),
      });
      showToast(`Refund of ${formatCurrency(amt)} recorded.`, 'success');
      await Promise.all([openDetail(detailPayment.id), fetchPayments()]);
    } catch (err: any) {
      showToast(err?.message || 'Refund failed', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusUpdate = async () => {
    if (!detailPayment || !nextStatus) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/admin/payments/${detailPayment.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: nextStatus,
          reason: statusReason.trim() || undefined,
        }),
      });
      showToast(`Payment status updated to ${nextStatus}.`, 'success');
      await Promise.all([openDetail(detailPayment.id), fetchPayments()]);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update status', 'error');
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleMethod = async (method: PaymentMethodConfig) => {
    setSavingMethodCode(method.code);
    try {
      const res = await apiFetch(`/api/admin/payment-methods/${method.code}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: !method.enabled }),
      });
      if (res?.data) {
        setMethods((prev) => prev.map((m) => (m.code === method.code ? res.data : m)));
      } else {
        await fetchMethods();
      }
      showToast(`${method.name} ${method.enabled ? 'disabled' : 'enabled'}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update payment method', 'error');
    } finally {
      setSavingMethodCode(null);
    }
  };

  const handleSaveMethodDetails = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingMethod) return;
    const fd = new FormData(e.currentTarget);
    const accountDetails: Record<string, any> = { ...(editingMethod.account_details_json || {}) };

    if (editingMethod.code === 'MANUAL_BANK') {
      accountDetails.bankName = String(fd.get('bankName') || '').trim();
      accountDetails.accountName = String(fd.get('accountName') || '').trim();
      accountDetails.accountNumber = String(fd.get('accountNumber') || '').trim();
      accountDetails.branchName = String(fd.get('branchName') || '').trim();
      accountDetails.routingNumber = String(fd.get('routingNumber') || '').trim();
    } else if (editingMethod.code === 'bKash' || editingMethod.code === 'Nagad') {
      accountDetails.accountNumber = String(fd.get('walletNumber') || '').trim();
      accountDetails.accountType = String(fd.get('accountType') || '').trim();
    }

    setSavingMethodCode(editingMethod.code);
    try {
      const res = await apiFetch(`/api/admin/payment-methods/${editingMethod.code}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: String(fd.get('name') || editingMethod.name).trim(),
          name_bn: String(fd.get('name_bn') || '').trim() || null,
          description: String(fd.get('description') || '').trim() || null,
          instructions: String(fd.get('instructions') || '').trim() || null,
          enabled: fd.get('enabled') === 'on',
          account_details: accountDetails,
        }),
      });
      if (res?.data) {
        setMethods((prev) => prev.map((m) => (m.code === editingMethod.code ? res.data : m)));
      }
      showToast(`${editingMethod.code} settings updated.`, 'success');
      setEditingMethod(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save payment method configuration', 'error');
    } finally {
      setSavingMethodCode(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setMethodFilter('ALL');
    setStatusFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  return (
    <div className="space-y-6 font-sans text-slate-900">
      {/* Header */}
      <div className="admin-panel-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-display font-bold text-[#0F172A] flex items-center gap-2.5">
            <CreditCard size={22} className="text-[#2563EB]" />
            Payment Management
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Monitor payment ledgers, review bank transfer proofs, settle COD orders, process refunds, and configure payment methods.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          leftIcon={<RefreshCw size={14} />}
          onClick={() => {
            if (subTab === 'methods') fetchMethods();
            else if (subTab === 'audit') fetchGlobalAuditLogs();
            else fetchPayments();
          }}
        >
          Refresh
        </Button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <KpiCard
          label="Total Payments"
          primary={String(kpis.totalPayments)}
          secondary={`Volume ${formatCurrency(kpis.totalVolume)}`}
          icon={<CreditCard size={18} className="text-slate-700" />}
        />
        <KpiCard
          label="Paid & Net Collected"
          primary={formatCurrency(kpis.netPaidVolume)}
          secondary={`${kpis.paidPayments} paid orders`}
          icon={<CheckCircle2 size={18} className="text-emerald-600" />}
        />
        <KpiCard
          label="Pending Verification"
          primary={String(kpis.pendingPayments)}
          secondary={`Awaiting ${formatCurrency(kpis.pendingVolume)}`}
          icon={<Clock size={18} className="text-amber-600" />}
        />
        <KpiCard
          label="Failed / Cancelled"
          primary={String(kpis.failedPayments)}
          secondary="Requires follow-up or retry"
          icon={<XCircle size={18} className="text-red-600" />}
        />
        <KpiCard
          label="Total Refunded"
          primary={formatCurrency(kpis.refundedVolume)}
          secondary={`${kpis.refundedCount} refunded payments`}
          icon={<RotateCcw size={18} className="text-slate-600" />}
        />
      </div>

      {/* Sub-Tabs */}
      <div className="card-surface p-2 flex flex-wrap gap-1.5">
        <SubTabButton
          active={subTab === 'transactions'}
          onClick={() => {
            setSubTab('transactions');
            setPage(1);
          }}
          icon={<FileText size={15} />}
          label={`All Transactions (${kpis.totalPayments})`}
        />
        <SubTabButton
          active={subTab === 'pending'}
          onClick={() => {
            setSubTab('pending');
            setPage(1);
          }}
          icon={<Clock size={15} />}
          label={`Pending Verification (${kpis.pendingPayments})`}
        />
        <SubTabButton
          active={subTab === 'methods'}
          onClick={() => setSubTab('methods')}
          icon={<SlidersHorizontal size={15} />}
          label="Payment Methods"
        />
        <SubTabButton
          active={subTab === 'audit'}
          onClick={() => setSubTab('audit')}
          icon={<History size={15} />}
          label="Audit Logs"
        />
      </div>

      {/* TRANSACTIONS & PENDING TABS */}
      {(subTab === 'transactions' || subTab === 'pending') && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="card-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <FormInput
              controlSize="sm"
              label="Search TrxID / Order # / Phone / Customer"
              leftAdornment={<Search size={14} />}
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. ORD-AT-2026, BKS..., 017..."
              containerClassName="sm:col-span-2 lg:col-span-4"
            />

            <FormSelect
              controlSize="sm"
              label="Method"
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value);
                setPage(1);
              }}
              containerClassName="lg:col-span-2"
            >
              <option value="ALL">All Methods</option>
              {ALL_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </FormSelect>

            {subTab === 'transactions' && (
              <FormSelect
                controlSize="sm"
                label="Status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                containerClassName="lg:col-span-2"
              >
                <option value="ALL">All Statuses</option>
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </FormSelect>
            )}

            <FormInput
              controlSize="sm"
              label="From Date"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              containerClassName={subTab === 'pending' ? 'lg:col-span-3' : 'lg:col-span-2'}
            />

            <FormInput
              controlSize="sm"
              label="To Date"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              containerClassName={subTab === 'pending' ? 'lg:col-span-2' : 'lg:col-span-1'}
            />

            <div className="sm:col-span-2 lg:col-span-1">
              <Button variant="outline" size="sm" fullWidth onClick={resetFilters}>
                Reset
              </Button>
            </div>
          </div>

          {/* Table */}
          <div className="card-surface overflow-hidden">
            {loadingList ? (
              <div className="p-10 text-center text-sm font-medium text-slate-500">Loading payment records...</div>
            ) : listError ? (
              <EmptyState
                tone="error"
                title="Unable to load payments"
                description={listError}
                actionLabel="Retry"
                onAction={fetchPayments}
                className="border-0 rounded-none shadow-none"
              />
            ) : payments.length === 0 ? (
              <EmptyState
                icon={<CreditCard size={24} />}
                title="No matching payments"
                description="No payment transactions match your current filters."
                actionLabel="Reset Filters"
                onAction={resetFilters}
                className="border-0 rounded-none shadow-none"
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Payment / Created</th>
                      <th className="py-3 px-4">Order / Customer</th>
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Reference & Proof</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-mono font-semibold text-slate-900">{p.id}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">{formatDateTime(p.created_at)}</div>
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="font-mono font-semibold text-[#2563EB]">
                            #{p.order_number || p.order_id}
                          </div>
                          <div className="text-slate-700 font-medium mt-0.5">
                            {p.customer_name || 'Guest'}
                          </div>
                          {p.customer_phone && (
                            <div className="text-[11px] text-slate-500 tabular-nums">{p.customer_phone}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                            {methodIcon(p.method)}
                            <span>{p.method}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {p.method === 'COD'
                              ? 'Offline Cash'
                              : p.method === 'MANUAL_BANK'
                                ? 'Manual Review'
                                : p.gateway_connected
                                  ? 'Gateway Live'
                                  : 'Gateway Disconnected'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 align-top space-y-0.5">
                          <div className="font-mono text-slate-800">
                            {p.trx_id ? `Trx: ${p.trx_id}` : 'No TrxID'}
                          </div>
                          {p.bank_name && <div className="text-[11px] text-slate-600">{p.bank_name}</div>}
                          {p.sender_number && (
                            <div className="text-[11px] text-slate-500 tabular-nums">From: {p.sender_number}</div>
                          )}
                          {p.sender_account && (
                            <div className="text-[11px] text-slate-500 font-mono">Acct: {p.sender_account}</div>
                          )}
                          {p.has_proof && (
                            <div className="text-[11px] font-semibold text-blue-700">Receipt attached</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top text-right tabular-nums">
                          <div className="font-bold text-slate-900">{formatCurrency(p.amount)}</div>
                          {p.refunded_amount > 0 && (
                            <div className="text-[11px] text-red-600 mt-0.5">
                              Refunded {formatCurrency(p.refunded_amount)}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 align-top">
                          <Badge variant={statusBadgeVariant(p.status)}>{p.status}</Badge>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            leftIcon={<Eye size={13} />}
                            onClick={() => openDetail(p.id)}
                          >
                            Manage
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <Pagination
              currentPage={meta.page}
              totalPages={meta.totalPages}
              totalItems={meta.total}
              pageSize={meta.limit}
              onPageChange={setPage}
              itemLabel="payments"
              className="border-0 border-t border-slate-200 rounded-none bg-slate-50"
            />
          </div>
        </div>
      )}

      {/* PAYMENT METHODS TAB */}
      {subTab === 'methods' && (
        <div className="space-y-4">
          {loadingMethods ? (
            <div className="card-surface p-10 text-center text-sm text-slate-500">
              Loading payment methods...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {methods.map((m) => (
                <div key={m.code} className="card-surface p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                          {methodIcon(m.code)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-bold text-slate-900 text-sm">{m.name}</h3>
                            <span className="font-mono text-[11px] text-slate-500">({m.code})</span>
                          </div>
                          <p className="text-[11px] text-slate-500">{gatewayModeLabel(m.mode, m.gateway_connected)}</p>
                        </div>
                      </div>
                      <Button
                        variant={m.enabled ? 'success' : 'outline'}
                        size="sm"
                        loading={savingMethodCode === m.code}
                        loadingText="Updating..."
                        onClick={() => handleToggleMethod(m)}
                      >
                        {m.enabled ? 'Enabled' : 'Disabled'}
                      </Button>
                    </div>

                    {m.description && <p className="text-xs text-slate-600 leading-relaxed">{m.description}</p>}

                    {m.instructions && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600">
                        <span className="font-semibold text-slate-800 block mb-0.5">Checkout Instructions:</span>
                        {m.instructions}
                      </div>
                    )}

                    {m.account_details_json && Object.keys(m.account_details_json).length > 0 && (
                      <div className="text-xs text-slate-600 space-y-1 border-t border-slate-100 pt-2.5">
                        {Object.entries(m.account_details_json).map(([k, v]) => (
                          <div key={k} className="flex justify-between gap-2">
                            <span className="text-slate-500 capitalize">{k.replace(/([A-Z])/g, ' $1')}:</span>
                            <span className="font-mono font-medium text-slate-900 text-right">
                              {Array.isArray(v) ? v.join(', ') : String(v)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      {m.mode === 'gateway_disconnected'
                        ? 'Gateway API not connected — API keys stored only in server env later'
                        : 'Public checkout configuration'}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingMethod(m)}
                    >
                      Configure
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AUDIT LOGS TAB */}
      {subTab === 'audit' && (
        <div className="card-surface overflow-hidden">
          {loadingAudit ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading payment audit logs...</div>
          ) : auditLogs.length === 0 ? (
            <EmptyState
              icon={<History size={24} />}
              title="No payment audit logs yet"
              description="Status transitions, manual verifications, and refund actions will appear here."
              className="border-0 rounded-none shadow-none"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Status Transition</th>
                    <th className="py-3 px-4">Payment / Order</th>
                    <th className="py-3 px-4">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.created_at)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{log.actor_name || log.actor_email || log.actor_role}</div>
                        <div className="text-[11px] text-slate-500 uppercase">{log.actor_role}</div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">{log.action}</td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        {log.previous_status || '—'} &rarr; {log.new_status || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <div>{log.payment_id || '—'}</div>
                        {log.order_number && <div className="text-[#2563EB]">#{log.order_number}</div>}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs">{log.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PAYMENT DETAIL & MANAGEMENT DRAWER/MODAL */}
      {selectedId && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[600] flex items-center justify-end">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-slate-200 p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-display font-bold text-[#0F172A]">Payment Details & Controls</h3>
                <p className="font-mono text-xs text-slate-500 mt-0.5">{selectedId}</p>
              </div>
              <IconButton
                variant="outline"
                size="sm"
                onClick={closeDetail}
                aria-label="Close payment details"
              >
                <X size={16} />
              </IconButton>
            </div>

            {detailLoading || !detailPayment ? (
              <div className="py-16 text-center text-sm text-slate-500">Loading payment details...</div>
            ) : (
              <>
                {/* Key Stats */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="text-[11px] font-semibold text-slate-500">Order Total</div>
                    <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {formatCurrency(detailPayment.amount)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="text-[11px] font-semibold text-slate-500">Refunded</div>
                    <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                      {formatCurrency(detailPayment.refunded_amount)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="text-[11px] font-semibold text-slate-500">Refundable</div>
                    <div className="text-base font-bold text-emerald-700 tabular-nums mt-0.5">
                      {formatCurrency(detailPayment.refundable_amount)}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <div className="text-[11px] font-semibold text-slate-500">Current Status</div>
                    <div className="mt-1">
                      <Badge variant={statusBadgeVariant(detailPayment.status)}>
                        {detailPayment.status}
                      </Badge>
                    </div>
                  </div>
                </div>

                {/* Order & Customer Metadata */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-500">Order:</span>{' '}
                      <span className="font-mono font-semibold text-slate-900">
                        #{detailPayment.order_number || detailPayment.order_id}
                      </span>{' '}
                      <span className="text-slate-500">({detailPayment.order_status || 'N/A'})</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Method:</span>{' '}
                      <span className="font-semibold text-slate-900">{detailPayment.method}</span>{' '}
                      <span className="text-slate-500">
                        ({detailPayment.gateway_connected ? 'Connected' : 'Offline / Disconnected'})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Customer:</span>{' '}
                      <span className="font-semibold text-slate-900">{detailPayment.customer_name || 'Guest'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Phone:</span>{' '}
                      <span className="font-mono text-slate-900">{detailPayment.customer_phone || '—'}</span>
                    </div>
                    {detailPayment.bank_name && (
                      <div>
                        <span className="text-slate-500">Bank:</span>{' '}
                        <span className="font-semibold text-slate-900">{detailPayment.bank_name}</span>
                      </div>
                    )}
                    {detailPayment.sender_account && (
                      <div>
                        <span className="text-slate-500">Sender Account:</span>{' '}
                        <span className="font-mono text-slate-900">{detailPayment.sender_account}</span>
                      </div>
                    )}
                    {detailPayment.sender_number && (
                      <div>
                        <span className="text-slate-500">Sender Wallet:</span>{' '}
                        <span className="font-mono text-slate-900">{detailPayment.sender_number}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-500">TrxID / Reference:</span>{' '}
                      <span className="font-mono font-semibold text-slate-900">{detailPayment.trx_id || '—'}</span>
                    </div>
                  </div>
                  {detailPayment.rejection_reason && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700">
                      <span className="font-semibold">Rejection / Failure Reason:</span> {detailPayment.rejection_reason}
                    </div>
                  )}
                  {detailPayment.notes && (
                    <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
                      <span className="font-semibold">Notes:</span> {detailPayment.notes}
                    </div>
                  )}
                </div>

                {/* Disconnected Gateway Honest Warning */}
                {!detailPayment.gateway_connected &&
                  (detailPayment.method === 'bKash' || detailPayment.method === 'Nagad' || detailPayment.method === 'SSLCommerz') && (
                    <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex items-start gap-2.5">
                      <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">{detailPayment.method} Gateway API Not Connected</div>
                        <p className="mt-0.5 text-amber-800">
                          Automated gateway verification will return <code>GATEWAY_NOT_CONNECTED</code> until merchant credentials are integrated.
                          Use manual verification only after confirming settlement in your merchant portal.
                        </p>
                      </div>
                    </div>
                  )}

                {/* Private Proof Viewer */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">Private Payment Proof</h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {detailPayment.has_proof
                          ? `${detailPayment.proof_filename} (${Math.round((detailPayment.proof_size || 0) / 1024)} KB • ${detailPayment.proof_mime})`
                          : 'No proof receipt uploaded yet.'}
                      </p>
                    </div>
                    {detailPayment.has_proof && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={proofLoading}
                        loadingText="Fetching..."
                        leftIcon={<Eye size={13} />}
                        onClick={() => (proofUrl ? revokeProofUrl() : handleLoadProof(detailPayment.id))}
                      >
                        {proofUrl ? 'Hide Proof' : 'Preview Proof'}
                      </Button>
                    )}
                  </div>

                  {proofUrl && (
                    <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                      {proofMime === 'application/pdf' ? (
                        <iframe src={proofUrl} title="Private Payment Proof PDF" className="w-full h-80" />
                      ) : (
                        <img src={proofUrl} alt="Private payment proof" className="max-h-80 w-full object-contain" />
                      )}
                    </div>
                  )}
                </div>

                {/* Manual Review / COD Settlement Actions */}
                {(detailPayment.status === 'PENDING' ||
                  detailPayment.status === 'PROCESSING' ||
                  detailPayment.status === 'FAILED') && (
                  <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck size={15} className="text-emerald-600" />
                      {detailPayment.method === 'COD' ? 'COD Cash Collection Settlement' : 'Admin Manual Review & Verification'}
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <FormInput
                        controlSize="sm"
                        label="Transaction ID / Receipt Ref (optional)"
                        type="text"
                        value={reviewTrxId}
                        onChange={(e) => setReviewTrxId(e.target.value)}
                        placeholder="e.g. BKS891234 / Deposit Ref"
                        className="font-mono"
                      />
                      <FormInput
                        controlSize="sm"
                        label="Audit Reason / Note *"
                        type="text"
                        value={reviewReason}
                        onChange={(e) => setReviewReason(e.target.value)}
                        placeholder="e.g. Verified statement match"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      {detailPayment.method === 'COD' ? (
                        <Button
                          variant="success"
                          size="sm"
                          loading={actionBusy}
                          leftIcon={<CheckCircle2 size={14} />}
                          onClick={() => handleVerifyAction('manual')}
                        >
                          Mark COD Cash Collected (PAID)
                        </Button>
                      ) : (
                        <>
                          <Button
                            variant="success"
                            size="sm"
                            loading={actionBusy}
                            leftIcon={<CheckCircle2 size={14} />}
                            onClick={() => handleManualReview('approve')}
                          >
                            Approve Payment (PAID)
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            loading={actionBusy}
                            leftIcon={<XCircle size={14} />}
                            onClick={() => handleManualReview('reject')}
                          >
                            Reject Payment (FAILED)
                          </Button>
                          {(detailPayment.method === 'bKash' ||
                            detailPayment.method === 'Nagad' ||
                            detailPayment.method === 'SSLCommerz') && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={actionBusy}
                              onClick={() => handleVerifyAction('gateway')}
                            >
                              Check Gateway API Status
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* Refund Form */}
                {(detailPayment.status === 'PAID' || detailPayment.status === 'PARTIALLY_REFUNDED') &&
                  detailPayment.refundable_amount > 0 && (
                    <form onSubmit={handleRefundSubmit} className="border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                          <RotateCcw size={15} className="text-slate-700" />
                          Process Refund (Full or Partial)
                        </h4>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-[#2563EB]"
                          onClick={() => setRefundAmount(String(detailPayment.refundable_amount))}
                        >
                          Fill Max ({formatCurrency(detailPayment.refundable_amount)})
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <FormInput
                          controlSize="sm"
                          label="Amount (৳)"
                          type="number"
                          step="0.01"
                          min="1"
                          max={detailPayment.refundable_amount}
                          value={refundAmount}
                          onChange={(e) => setRefundAmount(e.target.value)}
                          required
                          className="font-mono tabular-nums"
                        />
                        <FormInput
                          controlSize="sm"
                          label="Refund Ref"
                          type="text"
                          value={refundRef}
                          onChange={(e) => setRefundRef(e.target.value)}
                          placeholder="Bank/Wallet Ref"
                          className="font-mono"
                        />
                        <FormInput
                          controlSize="sm"
                          label="Reason"
                          type="text"
                          value={refundReason}
                          onChange={(e) => setRefundReason(e.target.value)}
                          placeholder="Customer return / cancellation"
                          required
                        />
                      </div>

                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        loading={actionBusy}
                      >
                        Issue Refund
                      </Button>
                    </form>
                  )}

                {/* Valid State Transition Control */}
                {STATUS_TRANSITIONS[detailPayment.status]?.length > 0 && (
                  <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Update Payment Status
                    </h4>
                    <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                      <FormSelect
                        controlSize="sm"
                        aria-label="Next payment status"
                        value={nextStatus}
                        onChange={(e) => setNextStatus(e.target.value as PaymentStatus | '')}
                        containerClassName="sm:w-48"
                      >
                        <option value="">Select transition...</option>
                        {STATUS_TRANSITIONS[detailPayment.status].map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </FormSelect>
                      <FormInput
                        controlSize="sm"
                        aria-label="Optional status note"
                        type="text"
                        value={statusReason}
                        onChange={(e) => setStatusReason(e.target.value)}
                        placeholder="Optional status note"
                        containerClassName="flex-1"
                      />
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={actionBusy || !nextStatus}
                        onClick={handleStatusUpdate}
                      >
                        Apply Status
                      </Button>
                    </div>
                  </div>
                )}

                {/* Refund History */}
                {detailRefunds.length > 0 && (
                  <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Refund History ({detailRefunds.length})
                    </h4>
                    <div className="space-y-2 text-xs">
                      {detailRefunds.map((rf) => (
                        <div key={rf.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-900">{rf.reason}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              Ref: {rf.refund_reference || rf.id} • {formatDateTime(rf.created_at)}
                            </div>
                          </div>
                          <div className="font-bold text-red-700 tabular-nums shrink-0">
                            -{formatCurrency(rf.amount)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Ledger Transactions */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Transaction Ledger ({detailTransactions.length})
                  </h4>
                  {detailTransactions.length === 0 ? (
                    <p className="text-xs text-slate-500">No ledger transactions recorded.</p>
                  ) : (
                    <div className="space-y-2 text-xs">
                      {detailTransactions.map((tx) => (
                        <div key={tx.id} className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex justify-between gap-3">
                          <div>
                            <div className="font-semibold text-slate-900">
                              {tx.type} • <span className="font-mono">{tx.status}</span>
                            </div>
                            <div className="text-[11px] text-slate-600">{tx.notes || tx.provider}</div>
                            {tx.external_trx_id && (
                              <div className="text-[11px] font-mono text-slate-500">Trx: {tx.external_trx_id}</div>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-slate-900 tabular-nums">{formatCurrency(tx.amount)}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">{formatDateTime(tx.created_at)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Per-Payment Audit Trail */}
                {detailAuditLogs.length > 0 && (
                  <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Audit Trail ({detailAuditLogs.length})
                    </h4>
                    <div className="space-y-1.5 text-xs">
                      {detailAuditLogs.map((al) => (
                        <div key={al.id} className="p-2 bg-slate-50 border border-slate-200 rounded-lg flex justify-between gap-2">
                          <div>
                            <span className="font-mono font-semibold text-slate-900">{al.action}</span>
                            {al.reason && <span className="text-slate-600"> — {al.reason}</span>}
                          </div>
                          <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                            {formatDateTime(al.created_at)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* PAYMENT METHOD CONFIGURATION MODAL */}
      <Modal
        open={Boolean(editingMethod)}
        onClose={() => setEditingMethod(null)}
        title={editingMethod ? `Configure ${editingMethod.name}` : ''}
        subtitle={editingMethod?.code}
        icon={<SlidersHorizontal size={18} />}
        size="lg"
        zIndexClass="z-[650]"
        bodyClassName="p-5 sm:p-6"
      >
        {editingMethod && (
          <form onSubmit={handleSaveMethodDetails} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormInput
                controlSize="sm"
                label="Display Name (EN)"
                name="name"
                defaultValue={editingMethod.name}
                required
              />
              <FormInput
                controlSize="sm"
                label="Display Name (BN)"
                name="name_bn"
                defaultValue={editingMethod.name_bn || ''}
              />
            </div>

            <FormInput
              controlSize="sm"
              label="Description"
              name="description"
              defaultValue={editingMethod.description || ''}
            />

            <FormTextarea
              label="Checkout Instructions"
              name="instructions"
              rows={3}
              defaultValue={editingMethod.instructions || ''}
            />

            {editingMethod.code === 'MANUAL_BANK' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <FormInput
                  controlSize="sm"
                  label="Bank Name"
                  name="bankName"
                  defaultValue={editingMethod.account_details_json?.bankName || ''}
                />
                <FormInput
                  controlSize="sm"
                  label="Account Title"
                  name="accountName"
                  defaultValue={editingMethod.account_details_json?.accountName || ''}
                />
                <FormInput
                  controlSize="sm"
                  label="Account Number"
                  name="accountNumber"
                  defaultValue={editingMethod.account_details_json?.accountNumber || ''}
                  className="font-mono"
                />
                <FormInput
                  controlSize="sm"
                  label="Branch Name"
                  name="branchName"
                  defaultValue={editingMethod.account_details_json?.branchName || ''}
                />
                <FormInput
                  controlSize="sm"
                  label="Routing Number"
                  name="routingNumber"
                  defaultValue={editingMethod.account_details_json?.routingNumber || ''}
                  className="font-mono"
                  containerClassName="sm:col-span-2"
                />
              </div>
            )}

            {(editingMethod.code === 'bKash' || editingMethod.code === 'Nagad') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <FormInput
                  controlSize="sm"
                  label="Wallet Number"
                  name="walletNumber"
                  defaultValue={editingMethod.account_details_json?.accountNumber || ''}
                  className="font-mono"
                />
                <FormInput
                  controlSize="sm"
                  label="Account Type"
                  name="accountType"
                  defaultValue={editingMethod.account_details_json?.accountType || 'Personal / Send Money'}
                />
              </div>
            )}

            <FormCheckbox
              name="enabled"
              defaultChecked={editingMethod.enabled}
              label="Enable method at checkout"
            />

            <div className="flex flex-wrap justify-end gap-2 pt-4 border-t border-slate-200">
              <Button
                variant="outline"
                size="md"
                onClick={() => setEditingMethod(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={savingMethodCode === editingMethod.code}
                loadingText="Saving..."
                leftIcon={<Save size={14} />}
              >
                Save Configuration
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function KpiCard({
  label,
  primary,
  secondary,
  icon,
}: {
  label: string;
  primary: string;
  secondary: string;
  icon: ReactNode;
}) {
  return (
    <div className="card-surface p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
        <span className="w-8 h-8 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
          {icon}
        </span>
      </div>
      <div className="text-xl font-bold text-[#0F172A] tabular-nums">{primary}</div>
      <div className="text-[11px] text-slate-500 tabular-nums">{secondary}</div>
    </div>
  );
}

function SubTabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
        active ? 'bg-[#2563EB] text-white shadow-xs shadow-[#2563EB]/20' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
