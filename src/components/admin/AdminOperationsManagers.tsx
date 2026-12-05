import { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Save,
  Upload,
  Receipt,
  User,
  Truck,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Search,
  ExternalLink,
  Link2,
  Eye,
  EyeOff,
  RefreshCw,
} from 'lucide-react';
import { cmsApiService } from '@/services/cmsApiService';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { apiFetch } from '@/lib/apiClient';
import { uploadImageFile } from '@/lib/uploadClient';
import { isAdminOrAbove } from '@/lib/rbac';
import { mapCategory, mapDeliveryArea, mapHeroSlide, mapOrder } from '@/lib/mappers';
import SafeImage from '@/components/common/SafeImage';
import {
  Button,
  IconButton,
  Badge,
  FormInput,
  FormSelect,
  FormCheckbox,
  Modal,
  Pagination,
  EmptyState,
} from '@/components/ui';
import type { AskConfirmFn } from './CmsManagers';

/* ============================================================================
   1. BANNER / HERO SLIDES MANAGER
   ============================================================================ */
type BannerPositionFilter = 'all' | 'main_slider' | 'side_top' | 'side_bottom';

const BANNER_POSITION_META: Record<
  'main_slider' | 'side_top' | 'side_bottom',
  { label: string; hint: string; badgeVariant: 'primary' | 'info' | 'warning' }
> = {
  main_slider: {
    label: 'Main Slider',
    hint: 'Left large hero carousel (recommended 16:9 widescreen)',
    badgeVariant: 'primary',
  },
  side_top: {
    label: 'Side Top',
    hint: 'Right column top promotional banner (recommended 16:9 / 3:2)',
    badgeVariant: 'info',
  },
  side_bottom: {
    label: 'Side Bottom',
    hint: 'Right column bottom promotional banner (recommended 16:9 / 3:2)',
    badgeVariant: 'warning',
  },
};

function isValidClientBannerImageUrl(val: string): boolean {
  if (!val || val.length > 512 || val.includes('..') || /[\r\n\0]/.test(val)) return false;
  if (/^\/(uploads|banners)\/[a-zA-Z0-9._/-]+$/i.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isValidClientDestinationUrl(val: string): boolean {
  if (!val) return true;
  if (val.length > 512 || val.startsWith('//') || /[\r\n\0]/.test(val)) return false;
  if (/^#[a-zA-Z0-9_-]{1,100}$/.test(val)) return true;
  if (/^\/(?!\/)[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=%]*$/.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function BannerManager({ askConfirm }: { askConfirm?: AskConfirmFn }) {
  const [banners, setBanners] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [positionFilter, setPositionFilter] = useState<BannerPositionFilter>('all');
  const [editing, setEditing] = useState<any | null>(null);
  const [position, setPosition] = useState<'main_slider' | 'side_top' | 'side_bottom'>('main_slider');
  const [imageUrl, setImageUrl] = useState('');
  const [cloudinaryId, setCloudinaryId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    const u1 = cmsApiService.subscribeCollection(
      'banners',
      (items) => setBanners(items.map(mapHeroSlide)),
      { includeDisabled: true }
    );
    const u2 = cmsApiService.subscribeCollection('categories', (items) =>
      setCategories(items.map(mapCategory))
    );
    return () => {
      u1();
      u2();
    };
  }, []);

  const openEditor = (banner?: any) => {
    if (banner) {
      const pos =
        banner.position === 'side_top' || banner.position === 'side_bottom'
          ? banner.position
          : 'main_slider';
      setEditing(banner);
      setPosition(pos);
      setImageUrl(banner.image || banner.image_url || '');
      setCloudinaryId(banner.cloudinary_public_id || banner.cloudinaryPublicId || '');
    } else {
      const defaultPos = positionFilter === 'all' ? 'main_slider' : positionFilter;
      const samePosCount = banners.filter((b) => (b.position || 'main_slider') === defaultPos).length;
      setEditing({
        enabled: true,
        order: samePosCount + 1,
        position: defaultPos,
        destinationUrl: '',
        openInNewTab: false,
        buttonText: 'Shop Now',
      });
      setPosition(defaultPos);
      setImageUrl('');
      setCloudinaryId('');
    }
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file, 'banners');
      setImageUrl(uploaded.url);
      setCloudinaryId(uploaded.public_id);
      showToast('Banner image uploaded!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleToggleEnabled = async (banner: any) => {
    const nextEnabled = banner.enabled === false;
    setTogglingId(banner.id);
    try {
      await cmsApiService.updateDoc('banners', banner.id, { enabled: nextEnabled });
      setBanners((prev) =>
        prev.map((item) => (item.id === banner.id ? { ...item, enabled: nextEnabled } : item))
      );
      showToast(
        nextEnabled ? `"${banner.title}" activated on storefront.` : `"${banner.title}" deactivated.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update banner status', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const title = String(fd.get('title') || '').trim();
    const cleanImg = imageUrl.trim();
    const destUrl = String(fd.get('destination_url') || '').trim();

    if (title.length < 2) {
      showToast('Banner title must be at least 2 characters.', 'error');
      return;
    }
    if (!isValidClientBannerImageUrl(cleanImg)) {
      showToast('Please upload a banner image or provide a valid http(s)://, /uploads/, or /banners/ image URL.', 'error');
      return;
    }
    if (!isValidClientDestinationUrl(destUrl)) {
      showToast('Destination URL must start with http(s)://, /, or # (no javascript: or data: links).', 'error');
      return;
    }

    const payload = {
      title,
      title_bn: String(fd.get('title_bn') || '').trim() || null,
      subtitle: String(fd.get('subtitle') || '').trim() || null,
      subtitle_bn: String(fd.get('subtitle_bn') || '').trim() || null,
      badge_text: String(fd.get('badge_text') || '').trim() || null,
      badge_text_bn: String(fd.get('badge_text_bn') || '').trim() || null,
      discount_text: String(fd.get('discount_text') || '').trim() || null,
      discount_text_bn: String(fd.get('discount_text_bn') || '').trim() || null,
      button_text: String(fd.get('button_text') || '').trim() || null,
      button_text_bn: String(fd.get('button_text_bn') || '').trim() || null,
      image_url: cleanImg,
      cloudinary_public_id: cloudinaryId || null,
      position,
      category_id: String(fd.get('category_id') || '').trim() || null,
      destination_url: destUrl || null,
      open_in_new_tab: fd.get('open_in_new_tab') === 'on',
      display_order: Math.max(0, parseInt(String(fd.get('display_order') || '0'), 10) || 0),
      enabled: fd.get('enabled') === 'on',
    };

    setSaving(true);
    try {
      if (editing?.id) {
        await cmsApiService.updateDoc('banners', editing.id, payload);
      } else {
        await cmsApiService.addDoc('banners', payload);
      }
      showToast('Banner saved!', 'success');
      setEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save banner', 'error');
    } finally {
      setSaving(false);
    }
  };

  const counts = {
    all: banners.length,
    main_slider: banners.filter((b) => (b.position || 'main_slider') === 'main_slider').length,
    side_top: banners.filter((b) => b.position === 'side_top').length,
    side_bottom: banners.filter((b) => b.position === 'side_bottom').length,
  };

  const visibleBanners = banners.filter((b) => {
    if (positionFilter === 'all') return true;
    return (b.position || 'main_slider') === positionFilter;
  });

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
            <ImageIcon className="text-[#2563EB]" size={24} />
            Banner Management ({banners.length})
          </h3>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Manage Main Slider, Side Top & Side Bottom promotional banners, destination URLs, ordering, and visibility
          </p>
        </div>
        <Button variant="primary" size="md" leftIcon={<Plus size={16} />} onClick={() => openEditor()}>
          Add Banner
        </Button>
      </div>

      {/* Position Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { key: 'all', label: `All (${counts.all})` },
            { key: 'main_slider', label: `Main Slider (${counts.main_slider})` },
            { key: 'side_top', label: `Side Top (${counts.side_top})` },
            { key: 'side_bottom', label: `Side Bottom (${counts.side_bottom})` },
          ] as { key: BannerPositionFilter; label: string }[]
        ).map((tab) => (
          <Button
            key={tab.key}
            type="button"
            variant={positionFilter === tab.key ? 'primary' : 'outline'}
            size="sm"
            onClick={() => setPositionFilter(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {visibleBanners.length === 0 ? (
        <EmptyState
          title="No Banners in This Section"
          description="Upload a promotional image, assign a position (Main Slider, Side Top, or Side Bottom), and set its destination URL."
          actionLabel="Add Banner"
          onAction={() => openEditor()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {visibleBanners.map((b) => {
            const posKey = (
              b.position === 'side_top' || b.position === 'side_bottom' ? b.position : 'main_slider'
            ) as 'main_slider' | 'side_top' | 'side_bottom';
            const posMeta = BANNER_POSITION_META[posKey];
            const isActive = b.enabled !== false;

            return (
              <div key={b.id} className="card-surface overflow-hidden flex flex-col">
                <div className="relative h-44 bg-slate-100">
                  {b.image && (
                    <SafeImage
                      src={b.image}
                      alt={b.title || 'Banner'}
                      className="w-full h-full object-cover"
                      fallbackIconSize={32}
                    />
                  )}
                  <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                    <Badge variant={posMeta.badgeVariant}>{posMeta.label}</Badge>
                  </div>
                  <div className="absolute top-3 right-3">
                    <Badge variant={isActive ? 'success' : 'dark'} pill>
                      {isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    {b.badgeText && (
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                        {b.badgeText}
                      </p>
                    )}
                    <h4 className="font-display font-bold text-[#0F172A] text-lg mt-0.5 line-clamp-1">
                      {b.title || 'Untitled Banner'}
                    </h4>
                    {b.subtitle && (
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">{b.subtitle}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 font-medium truncate max-w-full">
                        <Link2 size={13} className="text-slate-400 shrink-0" />
                        <span className="truncate">
                          {b.destinationUrl || b.destination_url || (b.categoryId ? `Category: ${b.categoryId}` : 'No destination URL')}
                        </span>
                      </span>
                      {(b.destinationUrl || b.destination_url) && (
                        <Badge variant="neutral" className="text-[10px]">
                          {b.openInNewTab ? (
                            <span className="inline-flex items-center gap-1">
                              <ExternalLink size={10} /> New Tab
                            </span>
                          ) : (
                            'Same Tab'
                          )}
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <span className="text-xs font-semibold text-slate-500 tabular-nums">
                      Order #{b.order ?? 0}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant={isActive ? 'outline' : 'success'}
                        size="sm"
                        loading={togglingId === b.id}
                        leftIcon={isActive ? <EyeOff size={13} /> : <Eye size={13} />}
                        onClick={() => handleToggleEnabled(b)}
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                      <IconButton
                        variant="outline"
                        size="sm"
                        aria-label="Edit banner"
                        onClick={() => openEditor(b)}
                      >
                        <Edit2 size={14} />
                      </IconButton>
                      <IconButton
                        variant="outline"
                        size="sm"
                        aria-label="Delete banner"
                        className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                        onClick={() => {
                          const runDelete = () =>
                            cmsApiService
                              .deleteDoc('banners', b.id)
                              .then(() => showToast('Banner deleted.', 'success'))
                              .catch((e) => showToast(e?.message || 'Delete failed', 'error'));
                          if (askConfirm) {
                            askConfirm({
                              title: 'Delete Banner?',
                              message: `Remove "${b.title}" permanently?`,
                              onConfirm: runDelete,
                            });
                          } else {
                            runDelete();
                          }
                        }}
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Banner' : 'New Banner'}
        icon={<ImageIcon size={18} />}
        size="2xl"
        zIndexClass="z-[350]"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormInput label="Banner Title (EN)" name="title" defaultValue={editing.title} required />
              <FormInput label="Banner Title (BN)" name="title_bn" defaultValue={editing.title_bn} />

              <FormSelect
                label="Banner Position"
                name="position"
                value={position}
                onChange={(e) =>
                  setPosition(
                    e.target.value === 'side_top' || e.target.value === 'side_bottom'
                      ? e.target.value
                      : 'main_slider'
                  )
                }
                hint={BANNER_POSITION_META[position].hint}
              >
                <option value="main_slider">Main Slider (Left Hero Carousel)</option>
                <option value="side_top">Side Top (Right Column Upper)</option>
                <option value="side_bottom">Side Bottom (Right Column Lower)</option>
              </FormSelect>

              <FormInput
                label="Display Order"
                name="display_order"
                type="number"
                min={0}
                defaultValue={editing.order ?? 0}
                hint="Lower numbers appear first inside the selected position"
              />

              <FormInput
                label="Destination URL"
                name="destination_url"
                defaultValue={editing.destinationUrl || editing.destination_url || ''}
                placeholder="/daily-deals or https://example.com/promo"
                hint="Supports internal paths (/daily-deals, /category/Laptops, #deals) or https:// links"
                containerClassName="sm:col-span-2"
              />

              <FormSelect
                label="Fallback Target Category (optional)"
                name="category_id"
                defaultValue={editing.categoryId || ''}
              >
                <option value="">None (use Destination URL)</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </FormSelect>

              <FormInput
                label="Button Label (EN)"
                name="button_text"
                defaultValue={editing.buttonText || 'Shop Now'}
              />
              <FormInput label="Button Label (BN)" name="button_text_bn" defaultValue={editing.buttonText_bn} />
              <FormInput label="Badge Text (EN)" name="badge_text" defaultValue={editing.badgeText} />
              <FormInput label="Badge Text (BN)" name="badge_text_bn" defaultValue={editing.badgeText_bn} />
              <FormInput label="Subtitle (EN)" name="subtitle" defaultValue={editing.subtitle} />
              <FormInput label="Subtitle (BN)" name="subtitle_bn" defaultValue={editing.subtitle_bn} />
              <FormInput
                label="Discount Tag (EN)"
                name="discount_text"
                defaultValue={editing.discountText}
                placeholder="Up to 25% Off"
              />
              <FormInput label="Discount Tag (BN)" name="discount_text_bn" defaultValue={editing.discountText_bn} />
            </div>

            <div className="space-y-2.5 pt-1">
              <label className="input-label">
                Banner Image <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <FormInput
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setCloudinaryId('');
                  }}
                  placeholder="https://... or /uploads/banners/..."
                  containerClassName="flex-1"
                />
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  loading={uploading}
                  loadingText="Uploading..."
                  leftIcon={imageUrl ? <RefreshCw size={14} /> : <Upload size={14} />}
                  onClick={() => fileRef.current?.click()}
                >
                  {imageUrl ? 'Replace Image' : 'Upload Image'}
                </Button>
                {imageUrl && (
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    onClick={() => {
                      setImageUrl('');
                      setCloudinaryId('');
                    }}
                  >
                    Clear
                  </Button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleUpload}
                />
              </div>

              {imageUrl ? (
                <div className="rounded-xl overflow-hidden border border-slate-200/80 bg-slate-900">
                  <SafeImage
                    src={imageUrl}
                    alt="Banner preview"
                    className={`w-full object-cover ${
                      position === 'main_slider' ? 'h-44 sm:h-52' : 'h-36 sm:h-40'
                    }`}
                    fallbackClassName="h-36 w-full bg-slate-100 flex items-center justify-center text-slate-400"
                    fallbackIconSize={28}
                  />
                </div>
              ) : (
                <div className="h-32 w-full rounded-xl border-2 border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-slate-400 text-xs font-semibold gap-1.5">
                  <ImageIcon size={24} />
                  <span>Upload JPG, PNG, or WebP banner artwork</span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <FormCheckbox
                name="enabled"
                defaultChecked={editing.enabled !== false}
                label="Active (visible on storefront)"
              />
              <FormCheckbox
                name="open_in_new_tab"
                defaultChecked={Boolean(editing.openInNewTab || editing.open_in_new_tab)}
                label="Open destination URL in a new tab"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" size="md" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={uploading}
                loading={saving}
                loadingText="Saving..."
                leftIcon={<Save size={15} />}
              >
                Save Banner
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================================
   2. ORDER MANAGER (Status Dropdown + Payment Verification + Invoice)
   ============================================================================ */
const ORDER_STATUSES = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'] as const;

export function OrderManager({
  onViewOrder,
  onViewCustomer,
}: {
  limit?: number;
  hideHeader?: boolean;
  onViewOrder?: (o: any) => void;
  onViewCustomer?: (c: any) => void;
}) {
  const [orders, setOrders] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmManualOrderId, setConfirmManualOrderId] = useState<string | null>(null);
  const { backendUser } = useAuth();
  const canVerifyPayments = isAdminOrAbove(backendUser?.roles);
  const { showToast } = useToast();

  useEffect(() => {
    return cmsApiService.subscribeCollection(
      'orders',
      (items, meta) => {
        setOrders(items.map(mapOrder));
        if (meta) {
          setTotalPages(meta.totalPages);
          setTotalOrders(meta.total);
        } else {
          setTotalPages(1);
          setTotalOrders(items.length);
        }
      },
      { page, limit: 20 }
    );
  }, [page]);

  const updateStatus = async (orderId: string, status: string) => {
    setBusyId(orderId);
    try {
      await apiFetch(`/api/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)));
      showToast(`Order status updated to ${status}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Status update failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const verifyPayment = async (order: any) => {
    setBusyId(order.id);
    try {
      let paymentId = order.paymentId ? String(order.paymentId) : '';
      if (!paymentId) {
        const searchTerm = encodeURIComponent(String(order.orderNumber || order.id));
        const payRes = await apiFetch(`/api/admin/payments?search=${searchTerm}&limit=10`);
        const list = Array.isArray(payRes?.data?.payments)
          ? payRes.data.payments
          : Array.isArray(payRes?.data)
            ? payRes.data
            : [];
        const matched = list.find(
          (p: any) => String(p.order_id) === String(order.id) || (order.orderNumber && String(p.order_number) === String(order.orderNumber))
        );
        if (matched?.id) {
          paymentId = String(matched.id);
        }
      }

      if (!paymentId) {
        throw new Error('Payment record ID not found for this order.');
      }

      await apiFetch(`/api/payments/${paymentId}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          trx_id: order.paymentDetails?.transactionId || undefined,
          verification_mode: 'manual',
          manual_confirmed: true,
          notes: 'Confirmed manually by administrator',
        }),
      });
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, paymentId, paymentStatus: 'PAID', payment_status: 'PAID' } : o
        )
      );
      setConfirmManualOrderId(null);
      showToast('Payment settled and marked as PAID!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Payment verification failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = orders.filter((o) => statusFilter === 'all' || o.status === statusFilter);

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
            <Receipt className="text-[#2563EB]" size={24} />
            Order Management ({totalOrders || orders.length})
          </h3>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Update fulfillment status, verify bKash/Nagad payments & print invoices
          </p>
        </div>
        <FormSelect
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          controlSize="sm"
          containerClassName="w-full sm:w-44"
        >
          <option value="all">All Statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </FormSelect>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Matching Orders"
          description="No orders found for the selected status filter."
          actionLabel={statusFilter !== 'all' ? 'Reset Filter' : undefined}
          onAction={statusFilter !== 'all' ? () => setStatusFilter('all') : undefined}
        />
      ) : (
        <div className="space-y-3.5">
          {filtered.map((o) => {
            const isOnlineOrBank =
              o.paymentMethod === 'MANUAL_BANK' ||
              o.paymentMethod === 'bKash' ||
              o.paymentMethod === 'Nagad' ||
              o.paymentMethod === 'SSLCommerz';
            const normalizedPayStatus = String(o.paymentStatus || 'PENDING').toUpperCase();
            const paySettled =
              normalizedPayStatus === 'PAID' ||
              normalizedPayStatus === 'VERIFIED' ||
              normalizedPayStatus === 'REFUNDED' ||
              normalizedPayStatus === 'PARTIALLY_REFUNDED';
            return (
              <div key={o.id} className="card-surface p-4 sm:p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display font-extrabold text-[#0F172A] text-base sm:text-lg tabular-nums">
                        #{String(o.orderNumber || o.id).toUpperCase()}
                      </span>
                      <Badge variant="neutral" pill>{o.paymentMethod}</Badge>
                      <Badge
                        variant={
                          normalizedPayStatus === 'PAID'
                            ? 'success'
                            : normalizedPayStatus === 'FAILED' || normalizedPayStatus === 'CANCELLED'
                              ? 'danger'
                              : 'warning'
                        }
                        pill
                      >
                        Payment: {normalizedPayStatus === 'UNPAID' ? 'PENDING' : normalizedPayStatus}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600 font-medium">
                      {o.customer?.firstName} {o.customer?.lastName} ({o.customer?.phone}) • {o.items?.length || o.totalItems || 0} items • {o.shippingArea}
                    </p>
                    {isOnlineOrBank &&
                      o.paymentDetails &&
                      (o.paymentDetails.bankName ||
                        o.paymentDetails.senderAccount ||
                        o.paymentDetails.senderNumber ||
                        o.paymentDetails.transactionId) && (
                        <p className="text-xs font-mono text-[#2563EB] bg-blue-50 border border-blue-100 px-3 py-1 rounded-lg inline-block mt-1">
                          {o.paymentDetails.bankName ? `Bank: ${o.paymentDetails.bankName} • ` : ''}
                          {o.paymentDetails.senderAccount ? `Acct: ${o.paymentDetails.senderAccount} • ` : ''}
                          {o.paymentDetails.senderNumber ? `Sender: ${o.paymentDetails.senderNumber} • ` : ''}
                          TrxID: {o.paymentDetails.transactionId || 'N/A'}
                        </p>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <p className="font-extrabold text-[#2563EB] text-lg sm:text-xl mr-1 tabular-nums">
                      ৳{Number(o.total || 0).toLocaleString()}
                    </p>

                    <FormSelect
                      disabled={busyId === o.id}
                      value={o.status}
                      onChange={(e) => updateStatus(o.id, e.target.value)}
                      controlSize="sm"
                      containerClassName="w-36"
                    >
                      {ORDER_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </FormSelect>

                    {canVerifyPayments && !paySettled && o.status !== 'Cancelled' && (
                      confirmManualOrderId === o.id ? (
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="success"
                            size="sm"
                            loading={busyId === o.id}
                            loadingText="Confirming..."
                            leftIcon={<CheckCircle2 size={14} />}
                            onClick={() => verifyPayment(o)}
                          >
                            Confirm PAID?
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyId === o.id}
                            onClick={() => setConfirmManualOrderId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="success"
                          size="sm"
                          disabled={busyId === o.id}
                          leftIcon={<CheckCircle2 size={14} />}
                          onClick={() => setConfirmManualOrderId(o.id)}
                        >
                          {o.paymentMethod === 'COD' ? 'Mark COD Paid' : 'Confirm Manual Payment'}
                        </Button>
                      )
                    )}

                    {onViewCustomer && (
                      <Button variant="outline" size="sm" onClick={() => onViewCustomer(o)}>
                        Customer
                      </Button>
                    )}

                    {onViewOrder && (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<FileText size={14} />}
                        onClick={() => onViewOrder(o)}
                      >
                        Invoice
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalOrders}
        pageSize={20}
        itemLabel="orders"
        onPageChange={setPage}
      />
    </div>
  );
}

/* ============================================================================
   3. CUSTOMER DIRECTORY MANAGER
   ============================================================================ */
export function CustomerManager({ onViewCustomer }: { onViewCustomer?: (u: any) => void }) {
  const [users, setUsers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    return cmsApiService.subscribeCollection(
      'users',
      (items, meta) => {
        setUsers(items);
        if (meta) {
          setTotalPages(meta.totalPages);
          setTotalUsers(meta.total);
        } else {
          setTotalPages(1);
          setTotalUsers(items.length);
        }
      },
      { page, limit: 20, search }
    );
  }, [page, search]);

  const handleStatusChange = async (userId: string, status: 'active' | 'inactive' | 'blocked') => {
    setBusyId(userId);
    try {
      await apiFetch(`/api/users/${userId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status } : u)));
      showToast(`User status updated to ${status}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update user status', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = users.filter((u) =>
    `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
            <User className="text-[#2563EB]" size={24} />
            Customer Directory ({totalUsers || users.length})
          </h3>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Inspect user roles, account status & order history
          </p>
        </div>
        <FormInput
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search customers..."
          leftAdornment={<Search size={15} />}
          containerClassName="w-full sm:w-72"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No Customers Found"
          description="Try adjusting your search query."
          actionLabel={search ? 'Clear Search' : undefined}
          onAction={search ? () => setSearch('') : undefined}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((u) => {
            const roles: string[] = Array.isArray(u.roles)
              ? u.roles
              : typeof u.role_names === 'string'
                ? u.role_names.split(',').filter(Boolean)
                : ['customer'];
            return (
              <div key={u.id} className="card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-[#0F172A]">{u.name || 'Customer'}</h4>
                    {roles.map((r) => (
                      <Badge key={r} variant={r.includes('admin') ? 'info' : 'primary'} pill>
                        {r}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums truncate">
                    {u.email || 'No email'} {u.phone ? `• ${u.phone}` : ''} • Orders: {u.total_orders ?? 0}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <FormSelect
                    disabled={busyId === u.id}
                    value={u.status || 'active'}
                    onChange={(e) => handleStatusChange(u.id, e.target.value as any)}
                    controlSize="sm"
                    containerClassName="w-32"
                    className={
                      u.status === 'blocked'
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : u.status === 'inactive'
                          ? 'bg-amber-50 border-amber-200 text-amber-700'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="blocked">Blocked</option>
                  </FormSelect>
                  {onViewCustomer && (
                    <Button variant="secondary" size="sm" onClick={() => onViewCustomer(u)}>
                      View Orders
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalUsers}
        pageSize={20}
        itemLabel="customers"
        onPageChange={setPage}
      />
    </div>
  );
}

/* ============================================================================
   4. SHIPPING / DELIVERY AREAS MANAGER
   ============================================================================ */
export function DeliveryOperationsManager({ askConfirm }: { askConfirm?: AskConfirmFn }) {
  const [zones, setZones] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const { showToast } = useToast();

  useEffect(() => {
    return cmsApiService.subscribeCollection(
      'deliveryAreas',
      (items) => setZones(items.map(mapDeliveryArea)),
      { includeDisabled: true }
    );
  }, []);

  const handleToggleActive = async (zone: any) => {
    const nextActive = !zone.active;
    setTogglingId(zone.id);
    try {
      await cmsApiService.updateDoc('deliveryAreas', zone.id, { active: nextActive });
      showToast(
        `${zone.name} ${nextActive ? 'enabled' : 'disabled'}!`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Status update failed', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    const rawCharge = String(fd.get('shipping_charge') ?? '').trim();
    const shipping_charge = Number(rawCharge);

    if (name.length < 2) {
      showToast('Delivery area name (min 2 chars) is required', 'error');
      return;
    }
    if (rawCharge === '' || !Number.isFinite(shipping_charge) || shipping_charge < 0) {
      showToast('Please enter a valid non-negative shipping fee (enter 0 only for Free Shipping)', 'error');
      return;
    }

    const payload = {
      name,
      name_bn: String(fd.get('name_bn') || '').trim() || null,
      shipping_charge: Math.round(shipping_charge * 100) / 100,
      estimated_days: String(fd.get('estimated_days') || '').trim() || null,
      estimated_days_bn: String(fd.get('estimated_days_bn') || '').trim() || null,
      active: fd.get('active') === 'on',
    };

    setSaving(true);
    try {
      if (editing?.id) {
        await cmsApiService.updateDoc('deliveryAreas', editing.id, payload);
      } else {
        await cmsApiService.addDoc('deliveryAreas', payload);
      }
      showToast('Delivery area saved!', 'success');
      setEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
            <Truck className="text-[#2563EB]" size={24} />
            Shipping / Delivery Areas ({zones.length})
          </h3>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            Configure Dhaka & Outside Dhaka delivery areas, exact shipping fees, and availability in MySQL
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus size={16} />}
          onClick={() => setEditing({ name: '', name_bn: '', shippingCharge: '', active: true, estimatedDays: '', estimatedDays_bn: '' })}
        >
          Add Delivery Area
        </Button>
      </div>

      {zones.length === 0 ? (
        <EmptyState
          title="No Delivery Areas Configured"
          description="Add Dhaka and Outside Dhaka delivery areas with exact shipping fees for checkout."
          actionLabel="Add Delivery Area"
          onAction={() => setEditing({ name: '', name_bn: '', shippingCharge: '', active: true, estimatedDays: '', estimatedDays_bn: '' })}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {zones.map((z) => {
            const charge = Number(z.shippingCharge ?? 0);
            return (
              <div
                key={z.id}
                className={`card-surface p-4 sm:p-5 flex flex-wrap justify-between items-center gap-4 ${
                  !z.active ? 'opacity-75 bg-slate-50/80' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-bold text-[#0F172A]">{z.name}</h4>
                    <Badge variant={z.active ? 'success' : 'neutral'} pill>
                      {z.active ? 'Active' : 'Disabled'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {z.name_bn ? `${z.name_bn} • ` : ''}
                    ETA: {z.estimatedDays || 'Standard'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {charge === 0 ? (
                    <Badge variant="success" className="font-mono font-bold mr-1">
                      Free Shipping (৳0)
                    </Badge>
                  ) : (
                    <span className="font-mono font-extrabold text-base text-[#2563EB] tabular-nums mr-1">
                      ৳{charge}
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={togglingId === z.id}
                    onClick={() => handleToggleActive(z)}
                    className={
                      z.active
                        ? 'text-amber-700 border-amber-200 hover:bg-amber-50'
                        : 'text-emerald-700 border-emerald-200 hover:bg-emerald-50'
                    }
                  >
                    {togglingId === z.id ? '...' : z.active ? 'Disable' : 'Enable'}
                  </Button>
                  <IconButton variant="outline" size="sm" aria-label="Edit delivery area" onClick={() => setEditing(z)}>
                    <Edit2 size={14} />
                  </IconButton>
                  <IconButton
                    variant="outline"
                    size="sm"
                    aria-label="Delete delivery area"
                    className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    onClick={() => {
                      const runDelete = () =>
                        cmsApiService
                          .deleteDoc('deliveryAreas', z.id)
                          .then(() => showToast('Delivery area deleted!', 'success'))
                          .catch((e) => showToast(e?.message || 'Delete failed', 'error'));
                      if (askConfirm) {
                        askConfirm({
                          title: 'Delete Delivery Area?',
                          message: `Remove "${z.name}"? Existing orders will retain their recorded shipping fee.`,
                          onConfirm: runDelete,
                        });
                      } else {
                        runDelete();
                      }
                    }}
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Delivery Area' : 'Add Delivery Area'}
        icon={<Truck size={18} />}
        size="md"
        zIndexClass="z-[350]"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <FormInput
              label="Area Name (EN)"
              name="name"
              defaultValue={editing.name}
              required
              placeholder="e.g. Dhaka City / Outside Dhaka"
            />
            <FormInput
              label="Area Name (BN)"
              name="name_bn"
              defaultValue={editing.name_bn}
              placeholder="যেমন: ঢাকা মেট্রো / ঢাকার বাইরে"
            />
            <div>
              <FormInput
                label="Shipping Fee (৳)"
                name="shipping_charge"
                type="number"
                min={0}
                step="0.01"
                defaultValue={editing.id ? editing.shippingCharge ?? 0 : editing.shippingCharge}
                placeholder="e.g. 80"
                required
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Enter the exact shipping fee in BDT (e.g. 80 for Dhaka, 150 for Outside Dhaka). Enter 0 only to offer Free Shipping for this area.
              </p>
            </div>
            <FormInput
              label="Estimated Delivery Time (EN)"
              name="estimated_days"
              defaultValue={editing.estimatedDays}
              placeholder="e.g. 1-2 Days"
            />
            <FormInput
              label="Estimated Delivery Time (BN)"
              name="estimated_days_bn"
              defaultValue={editing.estimatedDays_bn}
              placeholder="যেমন: ১-২ দিন"
            />
            <FormCheckbox name="active" defaultChecked={editing.active !== false} label="Enable this delivery area for checkout" />
            <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" loading={saving} loadingText="Saving...">
                Save Area
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
