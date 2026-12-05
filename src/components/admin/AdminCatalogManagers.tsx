import { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Save,
  X,
  Upload,
  ShoppingBag,
  LayoutGrid,
  Package,
  Ticket,
  Search,
  Layers,
  Power,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  Tag,
  AlertTriangle,
} from 'lucide-react';
import { cmsApiService } from '@/services/cmsApiService';
import { apiFetch } from '@/lib/apiClient';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { uploadImageFile } from '@/lib/uploadClient';
import { mapCategory, mapCoupon, mapProduct } from '@/lib/mappers';
import { getCompareAtProductPrice, getEffectiveProductPrice } from '@/utils/currency';
import SafeImage from '@/components/common/SafeImage';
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
import type { AskConfirmFn } from './CmsManagers';

function slugify(val: string, fallbackPrefix: string): string {
  const s = val
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || `${fallbackPrefix}-${Date.now()}`;
}

/* ============================================================================
   1. PRODUCT MANAGER (Full CRUD + Specs + Multi-Image Upload + Inventory)
   ============================================================================ */
export function ProductManager({ askConfirm }: { askConfirm?: AskConfirmFn }) {
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProducts, setTotalProducts] = useState(0);

  const [editing, setEditing] = useState<any | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [primaryCloudinaryId, setPrimaryCloudinaryId] = useState<string>('');
  const [newImageUrl, setNewImageUrl] = useState('');
  const [specs, setSpecs] = useState<{ label: string; value: string }[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [inventoryEditing, setInventoryEditing] = useState<any | null>(null);
  const [invStockQty, setInvStockQty] = useState('0');
  const [invReservedQty, setInvReservedQty] = useState('0');
  const [invLowThreshold, setInvLowThreshold] = useState('5');
  const [savingInv, setSavingInv] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { language } = useLanguage();
  const { showToast } = useToast();

  useEffect(() => {
    return cmsApiService.subscribeCollection(
      'products',
      (items, meta) => {
        setProducts(items.map(mapProduct));
        if (meta) {
          setTotalPages(meta.totalPages);
          setTotalProducts(meta.total);
        } else {
          setTotalPages(1);
          setTotalProducts(items.length);
        }
      },
      { includeDisabled: true, page, limit: 20 }
    );
  }, [page]);

  useEffect(() => {
    const u2 = cmsApiService.subscribeCollection(
      'categories',
      (items) => setCategories(items.map(mapCategory)),
      { includeDisabled: true }
    );
    const u3 = cmsApiService.subscribeCollection('subcategories', setSubcategories, {
      includeDisabled: true,
    });
    const u4 = cmsApiService.subscribeCollection('brands', setBrands, { includeDisabled: true });
    const u5 = cmsApiService.subscribeCollection('units', setUnits, { includeDisabled: true });
    return () => {
      u2();
      u3();
      u4();
      u5();
    };
  }, []);

  const openEditor = (prod?: any) => {
    if (prod) {
      setEditing(prod);
      const existingImgs = Array.isArray(prod.images) && prod.images.length > 0
        ? prod.images
        : prod.image
          ? [prod.image]
          : [];
      setImages(existingImgs);
      setPrimaryCloudinaryId(prod.primary_cloudinary_id || '');
      setSpecs(Array.isArray(prod.specs) ? prod.specs : []);
      setSelectedCategoryId(prod.categoryId || prod.category_id || '');
    } else {
      const defaultCatId = categories[0]?.id || '';
      setEditing({
        status: 'Active',
        enabled: true,
        featured: false,
        flash_sale: false,
        trending: false,
        isNew: true,
        unit: units[0]?.name || 'pcs',
        stock: 10,
      });
      setImages([]);
      setPrimaryCloudinaryId('');
      setSpecs([{ label: 'Warranty', value: '1 Year Official' }]);
      setSelectedCategoryId(defaultCatId);
    }
    setNewImageUrl('');
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file, 'products');
      setImages((prev) => {
        if (prev.length === 0) setPrimaryCloudinaryId(uploaded.public_id);
        return [...prev, uploaded.url];
      });
      showToast(language === 'en' ? 'Product image uploaded!' : 'পণ্যের ছবি আপলোড হয়েছে!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const addImageByUrl = () => {
    const trimmed = newImageUrl.trim();
    if (!trimmed) return;
    if (trimmed.startsWith('data:') || trimmed.length > 512) {
      showToast('Please enter a valid http/https image URL under 512 characters', 'error');
      return;
    }
    setImages((prev) => [...prev, trimmed]);
    setNewImageUrl('');
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    const sku = String(fd.get('sku') || '').trim();
    const slug = String(fd.get('slug') || '').trim() || slugify(name, 'prod');
    const description = String(fd.get('description') || '').trim();
    const price = Number(fd.get('price') || 0);
    const discountPriceRaw = String(fd.get('discount_price') || '').trim();
    const originalPriceRaw = String(fd.get('original_price') || '').trim();
    const discountPriceVal = discountPriceRaw ? Number(discountPriceRaw) : null;
    const originalPriceVal = originalPriceRaw ? Number(originalPriceRaw) : null;
    const stock = Math.max(0, parseInt(String(fd.get('stock') || '0'), 10) || 0);
    const categoryId = selectedCategoryId || String(fd.get('category_id') || '').trim();

    if (name.length < 2 || sku.length < 2 || !categoryId || description.length < 5) {
      showToast('Name, SKU, Category, and Description (min 5 chars) are required', 'error');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      showToast('Regular selling price must be non-negative', 'error');
      return;
    }
    if (discountPriceVal !== null && (!Number.isFinite(discountPriceVal) || discountPriceVal < 0)) {
      showToast('Discount price must be non-negative', 'error');
      return;
    }
    if (discountPriceVal !== null && discountPriceVal > 0 && discountPriceVal >= price) {
      showToast('Discount price must be strictly less than regular selling price', 'error');
      return;
    }
    if (images.length === 0) {
      showToast('At least one product image is required', 'error');
      return;
    }

    const cleanSpecs = specs.filter((s) => s.label.trim() && s.value.trim());
    const tagsRaw = String(fd.get('tags') || '').trim();
    const tags = tagsRaw ? tagsRaw.split(',').map((t) => t.trim()).filter(Boolean) : [];

    const payload: Record<string, any> = {
      name,
      name_bn: String(fd.get('name_bn') || '').trim() || null,
      sku,
      slug,
      category_id: categoryId,
      subcategory_id: String(fd.get('subcategory_id') || '').trim() || null,
      brand_id: String(fd.get('brand_id') || '').trim() || null,
      unit: String(fd.get('unit') || 'pcs').trim() || 'pcs',
      short_description: String(fd.get('short_description') || '').trim() || null,
      description,
      warranty: String(fd.get('warranty') || '').trim() || null,
      specs_json: cleanSpecs,
      tags_json: tags,
      price,
      discount_price: discountPriceVal,
      original_price: originalPriceVal,
      primary_image_url: images[0],
      primary_cloudinary_id: primaryCloudinaryId || null,
      images,
      stock,
      status: String(fd.get('status') || 'Active'),
      badge: String(fd.get('badge') || '').trim() || null,
      enabled: fd.get('enabled') === 'on',
      featured: fd.get('featured') === 'on',
      flash_sale: fd.get('flash_sale') === 'on',
      trending: fd.get('trending') === 'on',
      is_new: fd.get('is_new') === 'on',
    };

    setSaving(true);
    try {
      if (editing?.id) {
        await cmsApiService.updateDoc('products', editing.id, payload);
      } else {
        await cmsApiService.addDoc('products', payload);
      }
      showToast(language === 'en' ? 'Product saved!' : 'পণ্য সেভ হয়েছে!', 'success');
      setEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save product', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (prod: any) => {
    const runDelete = async () => {
      try {
        await cmsApiService.deleteDoc('products', prod.id);
        showToast('Product deleted', 'success');
      } catch (err: any) {
        showToast(err?.message || 'Delete failed', 'error');
      }
    };
    if (askConfirm) {
      askConfirm({
        title: language === 'en' ? 'Delete Product?' : 'পণ্য মুছবেন?',
        message: `Remove "${prod.name}" permanently from catalog?`,
        onConfirm: runDelete,
      });
    } else {
      runDelete();
    }
  };

  const openInventoryModal = (prod: any) => {
    const stockVal = Math.max(0, Number(prod.stock_qty ?? prod.stock ?? 0) || 0);
    const reservedVal = Math.max(0, Number(prod.reserved_qty ?? 0) || 0);
    const thresholdVal = Math.max(0, Number(prod.low_stock_threshold ?? 5) || 0);
    setInventoryEditing(prod);
    setInvStockQty(String(stockVal));
    setInvReservedQty(String(reservedVal));
    setInvLowThreshold(String(thresholdVal));
  };

  const handleSaveInventory = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!inventoryEditing?.id) return;
    const stock_qty = Math.max(0, parseInt(invStockQty, 10) || 0);
    const reserved_qty = Math.max(0, parseInt(invReservedQty, 10) || 0);
    const low_stock_threshold = Math.max(0, parseInt(invLowThreshold, 10) || 0);

    setSavingInv(true);
    try {
      const res = await apiFetch(`/api/inventory/${encodeURIComponent(inventoryEditing.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock_qty, reserved_qty, low_stock_threshold }),
      });
      if (!res?.success) {
        throw new Error(res?.error?.message || 'Failed to update inventory');
      }
      const nextAvailable = Math.max(0, stock_qty - reserved_qty);
      setProducts((prev) =>
        prev.map((item) =>
          item.id === inventoryEditing.id
            ? {
                ...item,
                stock: stock_qty,
                stock_qty,
                reserved_qty,
                available_qty: nextAvailable,
                low_stock_threshold,
                is_low_stock: nextAvailable <= low_stock_threshold,
              }
            : item
        )
      );
      showToast(language === 'en' ? 'Inventory updated!' : 'ইনভেন্টরি আপডেট হয়েছে!', 'success');
      setInventoryEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to update inventory', 'error');
    } finally {
      setSavingInv(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    const matchesSearch = `${p.name} ${p.sku} ${p.brand} ${p.category}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesCat = categoryFilter === 'all' || p.categoryId === categoryFilter || p.category === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const matchingSubcategories = subcategories.filter((s) => s.category_id === selectedCategoryId);

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <ShoppingBag className="text-[#2563EB] shrink-0" size={22} />
            <span>Product Catalog Management ({totalProducts || products.length})</span>
          </h3>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mt-1">
            Full CRUD, pricing, specs, Cloudinary images & stock levels
          </p>
        </div>
        <Button variant="primary" size="md" leftIcon={<Plus size={16} />} onClick={() => openEditor()}>
          Add Product
        </Button>
      </div>

      <div className="card-surface p-4 flex flex-col sm:flex-row gap-3">
        <FormInput
          containerClassName="flex-1"
          leftAdornment={<Search size={16} />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by product name, SKU, brand..."
        />
        <FormSelect
          containerClassName="sm:w-56"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
        >
          <option value="all">All Departments</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </FormSelect>
      </div>

      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag size={24} />}
          title="No products match your filter"
          description="Try clearing the search query or add a new product to the catalog."
          actionLabel="Add Product"
          onAction={() => openEditor()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredProducts.map((p) => (
            <div key={p.id} className="card-surface p-4 sm:p-5 flex items-center justify-between gap-3 sm:gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <SafeImage
                  src={p.image}
                  alt={p.name}
                  className="w-16 h-16 object-contain rounded-xl bg-slate-50 border border-slate-100 p-1.5 shrink-0"
                  fallbackClassName="w-16 h-16 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-slate-300 shrink-0"
                  fallbackIconSize={24}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-bold text-sm sm:text-base text-slate-900 truncate max-w-full">{p.name}</h4>
                    {p.enabled === false && <Badge variant="neutral" pill>Hidden</Badge>}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 truncate">
                    SKU: <span className="font-mono">{p.sku}</span> • {p.category}
                  </p>
                  <div className="flex items-center flex-wrap gap-2 mt-1.5">
                    {(() => {
                      const effective = getEffectiveProductPrice(p);
                      const compareAt = getCompareAtProductPrice(p);
                      return (
                        <div className="flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-sm font-black text-[#2563EB]">৳{effective.toLocaleString()}</span>
                          {compareAt > effective && (
                            <span className="text-[11px] text-slate-400 line-through">৳{compareAt.toLocaleString()}</span>
                          )}
                        </div>
                      );
                    })()}
                    {(() => {
                      const stockQty = Math.max(0, Number(p.stock_qty ?? p.stock ?? 0));
                      const reservedQty = Math.max(0, Number(p.reserved_qty ?? 0));
                      const availableQty = Math.max(0, Number(p.available_qty ?? (stockQty - reservedQty)));
                      const threshold = Math.max(0, Number(p.low_stock_threshold ?? 5));
                      const isOut = availableQty <= 0 || p.status === 'Out of Stock';
                      const isLow = !isOut && availableQty <= threshold;
                      return (
                        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                          <Badge variant={isOut ? 'danger' : isLow ? 'warning' : 'success'} pill>
                            {isOut ? (
                              'Out of Stock (0)'
                            ) : isLow ? (
                              <span className="inline-flex items-center gap-1">
                                <AlertTriangle size={11} />
                                Low: {availableQty} avail
                              </span>
                            ) : (
                              `Avail: ${availableQty} ${p.unit}`
                            )}
                          </Badge>
                          <span className="text-[11px] text-slate-500 font-semibold">
                            Stock: {stockQty} · Reserved: {reservedQty}
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <IconButton
                  variant="outline"
                  size="sm"
                  onClick={() => openInventoryModal(p)}
                  aria-label={`Adjust inventory for ${p.name}`}
                  title="Update stock & threshold"
                >
                  <Package size={14} />
                </IconButton>
                <IconButton variant="outline" size="sm" onClick={() => openEditor(p)} aria-label={`Edit ${p.name}`} title="Edit product">
                  <Edit2 size={14} />
                </IconButton>
                <IconButton
                  variant="outline"
                  size="sm"
                  onClick={() => handleDelete(p)}
                  aria-label={`Delete ${p.name}`}
                  title="Delete product"
                  className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}

      <Pagination
        currentPage={page}
        totalPages={totalPages}
        totalItems={totalProducts}
        pageSize={20}
        onPageChange={setPage}
        itemLabel="products"
      />

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Product' : 'Add New Product'}
        subtitle={editing?.sku ? `SKU: ${editing.sku}` : 'Create catalog product entry'}
        icon={<ShoppingBag size={18} />}
        size="3xl"
        zIndexClass="z-[350]"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormInput label="Product Name (EN)" name="name" defaultValue={editing.name} required />
              <FormInput label="Product Name (BN)" name="name_bn" defaultValue={editing.name_bn} />
              <FormInput label="SKU" name="sku" defaultValue={editing.sku} required />
              <FormInput label="Slug (auto if blank)" name="slug" defaultValue={editing.slug} placeholder="my-product-slug" />

              <FormSelect label="Category" name="category_id" value={selectedCategoryId} onChange={(e) => setSelectedCategoryId(e.target.value)} required>
                <option value="">Select Category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </FormSelect>

              <FormSelect label="Subcategory" name="subcategory_id" defaultValue={editing.subcategoryId || editing.subcategory_id || ''}>
                <option value="">None</option>
                {matchingSubcategories.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </FormSelect>

              <FormSelect label="Brand" name="brand_id" defaultValue={editing.brandId || editing.brand_id || ''}>
                <option value="">No Brand</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </FormSelect>

              <FormSelect label="Measurement Unit" name="unit" defaultValue={editing.unit || 'pcs'}>
                <option value="pcs">pcs</option>
                {units.filter((u) => u.name !== 'pcs').map((u) => (
                  <option key={u.id} value={u.name}>{u.name}</option>
                ))}
              </FormSelect>

              <FormInput label="Regular Selling Price (৳)" name="price" type="number" step="0.01" min={0} defaultValue={editing.price ?? 0} required />
              <FormInput label="Promo Discount Price (< Selling) (৳)" name="discount_price" type="number" step="0.01" min={0} defaultValue={editing.discount_price ?? ''} />
              <FormInput label="Compare-At / MRP Price (৳)" name="original_price" type="number" step="0.01" min={0} defaultValue={editing.originalPrice ?? editing.original_price ?? ''} />
              <FormInput label="Stock Quantity" name="stock" type="number" min={0} defaultValue={editing.stock ?? 0} required />

              <FormSelect label="Status" name="status" defaultValue={editing.status || 'Active'}>
                <option value="Active">Active</option>
                <option value="Out of Stock">Out of Stock</option>
                <option value="Draft">Draft</option>
                <option value="Inactive">Inactive</option>
              </FormSelect>

              <FormInput label="Warranty" name="warranty" defaultValue={editing.warranty} placeholder="e.g. 2 Years Official" />
              <FormInput label="Badge Label" name="badge" defaultValue={editing.badge} placeholder="e.g. Best Seller" />
              <FormInput label="Tags (comma-separated)" name="tags" defaultValue={Array.isArray(editing.tags) ? editing.tags.join(', ') : ''} placeholder="gaming, gpu, rtx" />
            </div>

            <div className="space-y-3">
              <label className="input-label">Product Images * (First image is primary)</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <FormInput
                  containerClassName="flex-1"
                  type="url"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  placeholder="Paste image URL (https://...)"
                />
                <div className="flex gap-2 shrink-0">
                  <Button variant="outline" size="md" onClick={addImageByUrl}>Add URL</Button>
                  <Button
                    variant="primary"
                    size="md"
                    loading={uploading}
                    loadingText="Uploading..."
                    leftIcon={<Upload size={14} />}
                    onClick={() => fileRef.current?.click()}
                  >
                    Upload Image
                  </Button>
                </div>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleImageUpload} />
              </div>

              {images.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {images.map((img, idx) => (
                    <div key={`${img}-${idx}`} className="relative p-2.5 bg-slate-50 rounded-2xl border border-slate-200 flex flex-col items-center gap-1.5">
                      <SafeImage src={img} alt={`Preview ${idx + 1}`} className="w-full h-20 object-contain rounded-lg" fallbackClassName="w-full h-20 rounded-lg bg-slate-100 flex items-center justify-center text-slate-300" fallbackIconSize={20} />
                      <span className="text-[10px] font-bold text-slate-500">{idx === 0 ? 'Primary' : `Gallery #${idx + 1}`}</span>
                      <button
                        type="button"
                        aria-label={`Remove image ${idx + 1}`}
                        onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1.5 right-1.5 w-6 h-6 bg-red-600 hover:bg-red-700 text-white rounded-full flex items-center justify-center cursor-pointer shadow-xs"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="input-label">Technical Specifications</label>
                <Button variant="ghost" size="sm" leftIcon={<Plus size={14} />} onClick={() => setSpecs((prev) => [...prev, { label: '', value: '' }])} className="text-[#2563EB]">
                  Add Spec Row
                </Button>
              </div>
              <div className="space-y-2">
                {specs.map((spec, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <FormInput
                      containerClassName="flex-1"
                      controlSize="sm"
                      value={spec.label}
                      onChange={(e) => setSpecs((prev) => prev.map((s, i) => (i === idx ? { ...s, label: e.target.value } : s)))}
                      placeholder="Label (e.g. VRAM)"
                    />
                    <div className="flex gap-2 flex-1 items-center">
                      <FormInput
                        containerClassName="flex-1"
                        controlSize="sm"
                        value={spec.value}
                        onChange={(e) => setSpecs((prev) => prev.map((s, i) => (i === idx ? { ...s, value: e.target.value } : s)))}
                        placeholder="Value (e.g. 12GB GDDR6X)"
                      />
                      <IconButton
                        variant="outline"
                        size="sm"
                        aria-label="Remove spec row"
                        onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-red-600 hover:bg-red-50 hover:border-red-200"
                      >
                        <Trash2 size={14} />
                      </IconButton>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <FormInput label="Short Summary" name="short_description" defaultValue={editing.short_description} />
            <FormTextarea label="Full Description" name="description" rows={4} defaultValue={editing.description} required />

            <div className="flex flex-wrap gap-x-5 gap-y-2 pt-1">
              <FormCheckbox name="enabled" label="Enabled" defaultChecked={editing.enabled !== false} />
              <FormCheckbox name="featured" label="Featured" defaultChecked={Boolean(editing.featured)} />
              <FormCheckbox name="flash_sale" label="Flash Sale" defaultChecked={Boolean(editing.flash_sale)} />
              <FormCheckbox name="trending" label="Trending" defaultChecked={Boolean(editing.trending)} />
              <FormCheckbox name="is_new" label="New Arrival" defaultChecked={Boolean(editing.isNew ?? editing.is_new)} />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" loading={saving} disabled={uploading} loadingText="Saving..." leftIcon={<Save size={16} />}>
                Save Product
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(inventoryEditing)}
        onClose={() => !savingInv && setInventoryEditing(null)}
        title={inventoryEditing ? `Manage Inventory: ${inventoryEditing.name}` : 'Manage Inventory'}
        subtitle={inventoryEditing?.sku ? `SKU: ${inventoryEditing.sku}` : undefined}
        icon={<Package size={18} />}
        size="md"
        zIndexClass="z-[360]"
      >
        {inventoryEditing && (
          <form onSubmit={handleSaveInventory} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 grid grid-cols-3 gap-2 text-center tabular-nums">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Stock Qty</p>
                <p className="text-base font-extrabold text-slate-900">{Math.max(0, parseInt(invStockQty, 10) || 0)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Reserved</p>
                <p className="text-base font-extrabold text-amber-600">{Math.max(0, parseInt(invReservedQty, 10) || 0)}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Available</p>
                <p className="text-base font-extrabold text-emerald-600">
                  {Math.max(0, (parseInt(invStockQty, 10) || 0) - (parseInt(invReservedQty, 10) || 0))}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormInput
                label="Total Stock Qty"
                type="number"
                min={0}
                required
                value={invStockQty}
                onChange={(e) => setInvStockQty(e.target.value)}
              />
              <FormInput
                label="Reserved Qty"
                type="number"
                min={0}
                required
                value={invReservedQty}
                onChange={(e) => setInvReservedQty(e.target.value)}
              />
              <FormInput
                label="Low-Stock Alert"
                type="number"
                min={0}
                required
                value={invLowThreshold}
                onChange={(e) => setInvLowThreshold(e.target.value)}
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="outline" size="sm" onClick={() => setInventoryEditing(null)} disabled={savingInv}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" loading={savingInv} leftIcon={<Save size={14} />}>
                Update Inventory
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================================
   2. CATEGORY & SUBCATEGORY MANAGER
   ============================================================================ */
export function CategoryManager({ askConfirm }: { askConfirm?: AskConfirmFn }) {
  const [categories, setCategories] = useState<any[]>([]);
  const [subcategories, setSubcategories] = useState<any[]>([]);
  const [allBrands, setAllBrands] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [cloudinaryId, setCloudinaryId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  const [subModalCat, setSubModalCat] = useState<any | null>(null);
  const [subName, setSubName] = useState('');
  const [subNameBn, setSubNameBn] = useState('');
  const [subOrder, setSubOrder] = useState<number>(1);
  const [subEnabled, setSubEnabled] = useState<boolean>(true);
  const [subBrandAssignments, setSubBrandAssignments] = useState<
    Array<{ brand_id: string; display_order: number; enabled: boolean }>
  >([]);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [savingSub, setSavingSub] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const { showToast } = useToast();

  useEffect(() => {
    const u1 = cmsApiService.subscribeCollection(
      'categories',
      (items) => {
        setCategories(items.map(mapCategory));
        setBrokenThumbs({});
      },
      { includeDisabled: true }
    );
    const u2 = cmsApiService.subscribeCollection('subcategories', setSubcategories, {
      includeDisabled: true,
    });
    const u3 = cmsApiService.subscribeCollection(
      'brands',
      (items) => {
        setAllBrands(
          [...items].sort(
            (a, b) =>
              Number(a.display_order ?? a.order ?? 0) - Number(b.display_order ?? b.order ?? 0) ||
              String(a.name || '').localeCompare(String(b.name || ''))
          )
        );
      },
      { includeDisabled: true }
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localPreviewUrl) {
        URL.revokeObjectURL(localPreviewUrl);
      }
    };
  }, [localPreviewUrl]);

  const clearLocalPreview = () => {
    if (localPreviewUrl) {
      URL.revokeObjectURL(localPreviewUrl);
      setLocalPreviewUrl(null);
    }
  };

  const openEditor = (cat?: any) => {
    clearLocalPreview();
    if (cat) {
      setEditing(cat);
      setNameInput(cat.name || '');
      setImageUrl(cat.image || cat.image_url || '');
      setCloudinaryId(cat.cloudinary_public_id || '');
    } else {
      setEditing({
        bgColor: '#FFFFFF',
        textColor: '#0F172A',
        order: categories.length + 1,
        enabled: true,
      });
      setNameInput('');
      setImageUrl('');
      setCloudinaryId('');
    }
  };

  const closeEditor = () => {
    clearLocalPreview();
    setEditing(null);
  };

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    clearLocalPreview();
    const objectUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(objectUrl);
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file, 'categories');
      setImageUrl(uploaded.url);
      setCloudinaryId(uploaded.public_id);
      clearLocalPreview();
      showToast('Category image uploaded! Preview updated — save category to apply.', 'success');
    } catch (err: any) {
      clearLocalPreview();
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRemoveImage = () => {
    clearLocalPreview();
    setImageUrl('');
    setCloudinaryId('');
    if (fileRef.current) fileRef.current.value = '';
    showToast('Category image removed. Save category to confirm.', 'info');
  };

  const handleToggleEnabled = async (cat: any) => {
    const nextEnabled = cat.enabled === false;
    try {
      await cmsApiService.updateDoc('categories', cat.id, { enabled: nextEnabled });
      showToast(
        nextEnabled ? `"${cat.name}" activated on storefront.` : `"${cat.name}" deactivated.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update category status', 'error');
    }
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    const cleanImg = imageUrl.trim();
    if (name.length < 2) {
      showToast('Category name (min 2 characters) is required', 'error');
      return;
    }
    if (cleanImg) {
      if (cleanImg.startsWith('data:') || cleanImg.length > 512) {
        showToast('Image URL must be a valid hosted or uploaded path (max 512 chars)', 'error');
        return;
      }
      if (!/^(https?:\/\/|\/uploads\/)/i.test(cleanImg)) {
        showToast('Image URL must start with http(s):// or /uploads/', 'error');
        return;
      }
    }

    const payload = {
      name,
      name_bn: String(fd.get('name_bn') || '').trim() || null,
      slug: String(fd.get('slug') || '').trim() || slugify(name, 'cat'),
      image_url: cleanImg ? cleanImg : null,
      cloudinary_public_id: cleanImg ? (cloudinaryId || null) : null,
      bg_color: '#FFFFFF',
      text_color: '#0F172A',
      display_order: parseInt(String(fd.get('display_order') || '0'), 10) || 0,
      enabled: fd.get('enabled') === 'on',
    };

    setSaving(true);
    try {
      if (editing?.id) {
        await cmsApiService.updateDoc('categories', editing.id, payload);
      } else {
        await cmsApiService.addDoc('categories', payload);
      }
      showToast('Category saved!', 'success');
      closeEditor();
    } catch (err: any) {
      showToast(err?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const resetSubForm = (catId?: string) => {
    const nextOrder = catId
      ? subcategories.filter((s) => s.category_id === catId).length + 1
      : 1;
    setEditingSubId(null);
    setSubName('');
    setSubNameBn('');
    setSubOrder(nextOrder);
    setSubEnabled(true);
    setSubBrandAssignments([]);
  };

  const toggleSubBrandAssignment = (brandId: string) => {
    setSubBrandAssignments((prev) => {
      const exists = prev.some((a) => a.brand_id === brandId);
      if (exists) {
        return prev
          .filter((a) => a.brand_id !== brandId)
          .map((a, idx) => ({ ...a, display_order: idx + 1 }));
      }
      return [...prev, { brand_id: brandId, display_order: prev.length + 1, enabled: true }];
    });
  };

  const moveSubBrandAssignment = (index: number, dir: -1 | 1) => {
    setSubBrandAssignments((prev) => {
      const target = index + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy.map((item, idx) => ({ ...item, display_order: idx + 1 }));
    });
  };

  const handleSaveSubcategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!subModalCat || subName.trim().length < 2) {
      showToast('Subcategory name (min 2 chars) is required', 'error');
      return;
    }
    setSavingSub(true);
    try {
      const normalizedAssignments = subBrandAssignments.map((a, idx) => ({
        brand_id: a.brand_id,
        display_order: Number.isFinite(Number(a.display_order)) ? Number(a.display_order) : idx + 1,
        enabled: a.enabled !== false,
      }));
      const payload = {
        category_id: subModalCat.id,
        name: subName.trim(),
        name_bn: subNameBn.trim() || null,
        slug: slugify(subName.trim(), 'sub'),
        display_order: Number.isFinite(Number(subOrder)) ? Number(subOrder) : 0,
        enabled: subEnabled,
        brand_assignments: normalizedAssignments,
      };
      if (editingSubId) {
        await cmsApiService.updateDoc('subcategories', editingSubId, payload);
      } else {
        await cmsApiService.addDoc('subcategories', payload);
      }
      resetSubForm(subModalCat.id);
      showToast('Subcategory & brand associations saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save subcategory', 'error');
    } finally {
      setSavingSub(false);
    }
  };

  const handleToggleSubEnabled = async (sub: any) => {
    const nextEnabled = sub.enabled === false || sub.enabled === 0;
    try {
      await cmsApiService.updateDoc('subcategories', sub.id, { enabled: nextEnabled });
      showToast(
        nextEnabled ? `"${sub.name}" activated in menu.` : `"${sub.name}" hidden from menu.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update subcategory status', 'error');
    }
  };

  const activePreviewSrc = localPreviewUrl || imageUrl.trim();

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <LayoutGrid className="text-[#2563EB] shrink-0" size={22} />
            <span>Categories & Subcategories ({categories.length})</span>
          </h3>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mt-1">
            Upload category icons, manage names & control storefront visibility
          </p>
        </div>
        <Button variant="primary" size="md" leftIcon={<Plus size={16} />} onClick={() => openEditor()}>
          Add Category
        </Button>
      </div>

      {categories.length === 0 ? (
        <EmptyState
          icon={<LayoutGrid size={24} />}
          title="No categories configured"
          description="Create your first product category to organize the catalog."
          actionLabel="Add Category"
          onAction={() => openEditor()}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {categories.map((c) => {
            const catSubs = subcategories.filter((s) => s.category_id === c.id);
            const hasThumb = Boolean(c.image && c.image.trim()) && !brokenThumbs[c.id];
            const isEnabled = c.enabled !== false;
            return (
              <div key={c.id} className="card-surface p-4 sm:p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 rounded-xl bg-white border border-slate-200/80 p-1.5 flex items-center justify-center shrink-0">
                    {hasThumb ? (
                      <img
                        src={c.image}
                        alt={c.name}
                        className="w-full h-full object-contain"
                        referrerPolicy="no-referrer"
                        onError={() => setBrokenThumbs((prev) => ({ ...prev, [c.id]: true }))}
                      />
                    ) : (
                      <div className="w-full h-full rounded-lg bg-slate-50 flex items-center justify-center text-[#2563EB]/60">
                        <LayoutGrid size={22} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-slate-900 truncate">{c.name}</h4>
                      <Badge variant={isEnabled ? 'success' : 'neutral'} pill>
                        {isEnabled ? 'Active' : 'Inactive'}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">{c.name_bn || '—'}</p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      {catSubs.length} subcategories • Order #{c.order} • {c.image ? 'Icon set' : 'No icon'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-slate-100 gap-2 flex-wrap">
                  <Button
                    variant="outline"
                    size="sm"
                    leftIcon={<Layers size={13} />}
                    onClick={() => {
                      setSubModalCat(c);
                      resetSubForm(c.id);
                    }}
                    className="text-[#2563EB] bg-sky-50/70 border-sky-200 hover:bg-sky-100"
                  >
                    Subcategories ({catSubs.length})
                  </Button>
                  <div className="flex gap-1.5 shrink-0">
                    <IconButton
                      variant="outline"
                      size="sm"
                      aria-label={isEnabled ? 'Deactivate category' : 'Activate category'}
                      title={isEnabled ? 'Deactivate category' : 'Activate category'}
                      onClick={() => handleToggleEnabled(c)}
                      className={
                        isEnabled
                          ? 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-amber-50 hover:text-amber-600 hover:border-amber-200'
                          : 'bg-slate-50 text-slate-500 hover:bg-emerald-50 hover:text-emerald-600 hover:border-emerald-200'
                      }
                    >
                      <Power size={14} />
                    </IconButton>
                    <IconButton variant="outline" size="sm" aria-label={`Edit ${c.name}`} title="Edit category" onClick={() => openEditor(c)}>
                      <Edit2 size={14} />
                    </IconButton>
                    <IconButton
                      variant="outline"
                      size="sm"
                      aria-label={`Delete ${c.name}`}
                      title="Delete category"
                      onClick={() => {
                        const runDelete = () =>
                          cmsApiService
                            .deleteDoc('categories', c.id)
                            .then(() => showToast(`Category "${c.name}" deleted.`, 'success'))
                            .catch((err) => showToast(err?.message || 'Delete failed', 'error'));
                        if (askConfirm) {
                          askConfirm({
                            title: 'Delete Category?',
                            message: `Delete "${c.name}"? Deletion is blocked if products or subcategories still reference this category.`,
                            onConfirm: runDelete,
                          });
                        } else {
                          runDelete();
                        }
                      }}
                      className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 size={14} />
                    </IconButton>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={closeEditor}
        title={editing?.id ? 'Edit Category' : 'Add Category'}
        icon={<LayoutGrid size={18} />}
        size="lg"
        zIndexClass="z-[350]"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <FormInput
              label="Category Name (EN)"
              name="name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              required
              placeholder="e.g. Graphics Cards"
            />
            <FormInput label="Category Name (BN)" name="name_bn" defaultValue={editing.name_bn} />
            <FormInput label="Slug" name="slug" defaultValue={editing.slug} placeholder="auto-generated" />

            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <label className="input-label">Category Icon / Image (Optional)</label>
                <span className="text-[11px] text-slate-400 font-medium">PNG, JPG, WebP</span>
              </div>

              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-36 min-h-[124px] bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3 flex flex-col items-center justify-center text-center gap-2.5 shrink-0">
                  <div className="w-16 h-16 flex items-center justify-center">
                    {activePreviewSrc ? (
                      <img src={activePreviewSrc} alt={nameInput || 'Category preview'} className="w-full h-full object-contain" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-full h-full rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center text-[#2563EB]/60">
                        <LayoutGrid size={24} />
                      </div>
                    )}
                  </div>
                  <span className="text-xs font-semibold text-[#0F172A] line-clamp-2 leading-tight">
                    {nameInput.trim() || 'Category Name'}
                  </span>
                </div>

                <div className="flex-1 w-full space-y-2.5">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      loading={uploading}
                      loadingText="Uploading..."
                      leftIcon={activePreviewSrc ? <RefreshCw size={14} /> : <Upload size={14} />}
                      onClick={() => fileRef.current?.click()}
                    >
                      {activePreviewSrc ? 'Replace Image' : 'Upload Image'}
                    </Button>

                    {activePreviewSrc && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={uploading}
                        leftIcon={<Trash2 size={14} />}
                        onClick={handleRemoveImage}
                        className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                      >
                        Remove
                      </Button>
                    )}
                  </div>

                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleUpload} />

                  <FormInput
                    controlSize="sm"
                    value={imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      if (!e.target.value.trim()) setCloudinaryId('');
                    }}
                    placeholder="Or paste https://... (leave blank for placeholder icon)"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <FormInput label="Display Order" name="display_order" type="number" defaultValue={editing.order ?? 0} />
              <div className="pb-1">
                <FormCheckbox name="enabled" label="Active on Storefront" defaultChecked={editing.enabled !== false} />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={closeEditor}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" loading={saving} disabled={uploading} loadingText="Saving..." leftIcon={<Save size={16} />}>
                Save Category
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(subModalCat)}
        onClose={() => {
          setSubModalCat(null);
          resetSubForm();
        }}
        title={subModalCat ? `Subcategories & Brands — ${subModalCat.name}` : 'Subcategories'}
        subtitle="Configure Level 2 subcategories, display order, visibility & Level 3 associated brands"
        icon={<Layers size={18} />}
        size="2xl"
        zIndexClass="z-[360]"
      >
        {subModalCat && (
          <div className="space-y-6">
            <form onSubmit={handleSaveSubcategory} className="space-y-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">
                  {editingSubId ? 'Edit Subcategory & Brand Links' : 'Add Subcategory'}
                </h4>
                {editingSubId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => resetSubForm(subModalCat.id)}
                    className="text-xs text-slate-500"
                  >
                    Cancel Edit
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormInput
                  label="Subcategory Name (EN)"
                  controlSize="sm"
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="e.g. All-in-One PC"
                  required
                />
                <FormInput
                  label="Subcategory Name (BN)"
                  controlSize="sm"
                  value={subNameBn}
                  onChange={(e) => setSubNameBn(e.target.value)}
                  placeholder="বাংলা নাম"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <FormInput
                  label="Display Order"
                  controlSize="sm"
                  type="number"
                  min={0}
                  value={subOrder}
                  onChange={(e) => setSubOrder(parseInt(e.target.value || '0', 10) || 0)}
                />
                <div className="pb-1">
                  <FormCheckbox
                    label="Active in Navigation Menu"
                    checked={subEnabled}
                    onChange={(e) => setSubEnabled(e.target.checked)}
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="input-label flex items-center gap-1.5">
                    <Tag size={13} className="text-[#2563EB]" />
                    <span>Assign Brands (Level 3 Dropdown)</span>
                  </label>
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    {subBrandAssignments.length} selected
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2.5 bg-white rounded-xl border border-slate-200/80">
                  {allBrands.length === 0 ? (
                    <span className="text-xs text-slate-400">No brands available. Add brands in the Brands tab first.</span>
                  ) : (
                    allBrands.map((b) => {
                      const assigned = subBrandAssignments.some((a) => a.brand_id === b.id);
                      const brandDisabled = b.enabled === false || b.enabled === 0;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => toggleSubBrandAssignment(b.id)}
                          className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            assigned
                              ? 'bg-[#2563EB] text-white border-[#2563EB] shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#2563EB]'
                          }`}
                        >
                          <span>{b.name}</span>
                          {brandDisabled && (
                            <span className={`text-[10px] ${assigned ? 'text-sky-100' : 'text-slate-400'}`}>(Hidden)</span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>

                {subBrandAssignments.length > 0 && (
                  <div className="space-y-1.5 bg-white rounded-xl border border-slate-200/80 p-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 px-1">
                      Assigned Brand Order & Visibility
                    </p>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto">
                      {subBrandAssignments.map((item, idx) => {
                        const brandObj = allBrands.find((b) => b.id === item.brand_id);
                        return (
                          <div
                            key={item.brand_id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-[11px] font-bold text-slate-400 tabular-nums w-5">
                                #{idx + 1}
                              </span>
                              <span className="text-xs font-bold text-slate-800 truncate">
                                {brandObj?.name || item.brand_id}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 cursor-pointer mr-1">
                                <input
                                  type="checkbox"
                                  checked={item.enabled}
                                  onChange={(e) =>
                                    setSubBrandAssignments((prev) =>
                                      prev.map((a, i) => (i === idx ? { ...a, enabled: e.target.checked } : a))
                                    )
                                  }
                                  className="rounded border-slate-300 text-[#2563EB] focus:ring-[#2563EB]"
                                />
                                <span>Active</span>
                              </label>
                              <IconButton
                                variant="outline"
                                size="sm"
                                aria-label="Move brand up"
                                disabled={idx === 0}
                                onClick={() => moveSubBrandAssignment(idx, -1)}
                              >
                                <ArrowUp size={12} />
                              </IconButton>
                              <IconButton
                                variant="outline"
                                size="sm"
                                aria-label="Move brand down"
                                disabled={idx === subBrandAssignments.length - 1}
                                onClick={() => moveSubBrandAssignment(idx, 1)}
                              >
                                <ArrowDown size={12} />
                              </IconButton>
                              <IconButton
                                variant="outline"
                                size="sm"
                                aria-label={`Unassign ${brandObj?.name || 'brand'}`}
                                onClick={() => toggleSubBrandAssignment(item.brand_id)}
                                className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                              >
                                <X size={12} />
                              </IconButton>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="submit" variant="primary" size="sm" loading={savingSub} loadingText="Saving..." leftIcon={<Save size={14} />}>
                  {editingSubId ? 'Update Subcategory' : 'Add Subcategory'}
                </Button>
              </div>
            </form>

            <div className="space-y-2">
              {subcategories.filter((s) => s.category_id === subModalCat.id).length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6 bg-slate-50 rounded-xl border border-slate-100">
                  No subcategories added for {subModalCat.name} yet.
                </p>
              ) : (
                [...subcategories]
                  .filter((s) => s.category_id === subModalCat.id)
                  .sort(
                    (a, b) =>
                      Number(a.display_order ?? 0) - Number(b.display_order ?? 0) ||
                      String(a.name || '').localeCompare(String(b.name || ''))
                  )
                  .map((sub) => {
                    const isSubActive = sub.enabled !== false && sub.enabled !== 0;
                    const linkedBrands: any[] = Array.isArray(sub.brands) ? sub.brands : [];
                    return (
                      <div key={sub.id} className="p-3.5 bg-slate-50 border border-slate-200/70 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-bold text-slate-900 truncate">{sub.name}</p>
                            {sub.name_bn && <span className="text-xs text-slate-500 truncate">({sub.name_bn})</span>}
                            <Badge variant={isSubActive ? 'success' : 'neutral'} pill>
                              {isSubActive ? 'Active' : 'Hidden'}
                            </Badge>
                            <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                              Order #{sub.display_order ?? 0}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {linkedBrands.length === 0 ? (
                              <span className="text-[11px] text-slate-400">No brands assigned</span>
                            ) : (
                              linkedBrands.map((br: any) => (
                                <span
                                  key={br.id}
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border ${
                                    br.link_enabled !== false && br.brand_enabled !== false
                                      ? 'bg-white text-slate-700 border-slate-200'
                                      : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                                  }`}
                                >
                                  {br.name}
                                </span>
                              ))
                            )}
                          </div>
                        </div>
                        <div className="flex gap-1.5 shrink-0 self-end sm:self-center">
                          <IconButton
                            variant="outline"
                            size="sm"
                            aria-label={isSubActive ? `Hide ${sub.name}` : `Activate ${sub.name}`}
                            title={isSubActive ? 'Deactivate subcategory' : 'Activate subcategory'}
                            onClick={() => handleToggleSubEnabled(sub)}
                            className={
                              isSubActive
                                ? 'bg-emerald-50 text-emerald-600 border-emerald-200 hover:bg-amber-50 hover:text-amber-600'
                                : 'bg-white text-slate-500 hover:bg-emerald-50 hover:text-emerald-600'
                            }
                          >
                            <Power size={13} />
                          </IconButton>
                          <IconButton
                            variant="outline"
                            size="sm"
                            aria-label={`Edit ${sub.name}`}
                            title="Edit subcategory & brands"
                            onClick={() => {
                              setEditingSubId(sub.id);
                              setSubName(sub.name);
                              setSubNameBn(sub.name_bn || '');
                              setSubOrder(Number(sub.display_order ?? 0));
                              setSubEnabled(isSubActive);
                              setSubBrandAssignments(
                                linkedBrands.map((b: any, idx: number) => ({
                                  brand_id: String(b.id),
                                  display_order: Number(b.display_order ?? idx + 1),
                                  enabled: b.link_enabled !== false,
                                }))
                              );
                            }}
                          >
                            <Edit2 size={13} />
                          </IconButton>
                          <IconButton
                            variant="outline"
                            size="sm"
                            aria-label={`Delete ${sub.name}`}
                            title="Delete subcategory"
                            onClick={() =>
                              cmsApiService
                                .deleteDoc('subcategories', sub.id)
                                .then(() => {
                                  if (editingSubId === sub.id) resetSubForm(subModalCat.id);
                                  showToast(`Subcategory "${sub.name}" deleted.`, 'success');
                                })
                                .catch((e) => showToast(e?.message || 'Delete failed', 'error'))
                            }
                            className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 size={13} />
                          </IconButton>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================================
   3. MEASUREMENT UNIT MANAGER
   ============================================================================ */
export function MeasurementUnitManager({ askConfirm }: { askConfirm?: AskConfirmFn }) {
  const [units, setUnits] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    return cmsApiService.subscribeCollection('units', setUnits, { includeDisabled: true });
  }, []);

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    if (!name) {
      showToast('Unit name is required', 'error');
      return;
    }
    const payload = {
      name,
      name_bn: String(fd.get('name_bn') || '').trim() || null,
      display_order: parseInt(String(fd.get('display_order') || '0'), 10) || 0,
      enabled: fd.get('enabled') === 'on',
    };
    setSaving(true);
    try {
      if (editing?.id) {
        await cmsApiService.updateDoc('units', editing.id, payload);
      } else {
        await cmsApiService.addDoc('units', payload);
      }
      showToast('Measurement unit saved!', 'success');
      setEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save unit', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Package className="text-[#2563EB] shrink-0" size={22} />
            <span>Measurement Units ({units.length})</span>
          </h3>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mt-1">
            Manage product quantity units (pcs, box, set, meter, kg)
          </p>
        </div>
        <Button variant="primary" size="md" leftIcon={<Plus size={16} />} onClick={() => setEditing({ enabled: true, display_order: units.length + 1 })}>
          Add Unit
        </Button>
      </div>

      {units.length === 0 ? (
        <EmptyState
          icon={<Package size={24} />}
          title="No measurement units configured"
          description="Add quantity units like pcs, box, or set for products."
          actionLabel="Add Unit"
          onAction={() => setEditing({ enabled: true, display_order: 1 })}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {units.map((u) => (
            <div key={u.id} className="card-surface p-4 sm:p-5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="font-bold text-slate-900 truncate">{u.name}</h4>
                <p className="text-xs text-slate-500 tabular-nums truncate">{u.name_bn || '—'} • Order #{u.display_order ?? 0}</p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <IconButton variant="outline" size="sm" aria-label={`Edit ${u.name}`} onClick={() => setEditing(u)}>
                  <Edit2 size={14} />
                </IconButton>
                <IconButton
                  variant="outline"
                  size="sm"
                  aria-label={`Delete ${u.name}`}
                  onClick={() => {
                    const runDelete = () => cmsApiService.deleteDoc('units', u.id).catch((e) => showToast(e?.message || 'Delete failed', 'error'));
                    if (askConfirm) {
                      askConfirm({ title: 'Delete Unit?', message: `Remove unit "${u.name}"?`, onConfirm: runDelete });
                    } else {
                      runDelete();
                    }
                  }}
                  className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Unit' : 'Add Measurement Unit'}
        icon={<Package size={18} />}
        size="md"
        zIndexClass="z-[350]"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <FormInput label="Unit Name (EN)" name="name" defaultValue={editing.name} required placeholder="pcs" />
            <FormInput label="Unit Name (BN)" name="name_bn" defaultValue={editing.name_bn} placeholder="পিস" />
            <FormInput label="Display Order" name="display_order" type="number" defaultValue={editing.display_order ?? 0} />
            <FormCheckbox name="enabled" label="Enabled" defaultChecked={editing.enabled !== false} />
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" loading={saving} loadingText="Saving..." leftIcon={<Save size={15} />}>
                Save Unit
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================================
   4. COUPON MANAGER
   ============================================================================ */
export function CouponManager({ askConfirm }: { askConfirm?: AskConfirmFn }) {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [editing, setEditing] = useState<any | null>(null);
  const [saving, setSaving] = useState(false);
  const { showToast } = useToast();

  useEffect(() => {
    return cmsApiService.subscribeCollection('coupons', (items) => {
      setCoupons(items.map(mapCoupon));
    });
  }, []);

  const toMysqlDatetime = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    return trimmed.includes('T')
      ? trimmed.replace('T', ' ') + (trimmed.length === 16 ? ':00' : '')
      : trimmed;
  };

  const handleSave = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const code = String(fd.get('code') || '').trim().toUpperCase();
    const discount_type = String(fd.get('discount_type') || 'fixed');
    const discount_value = Number(fd.get('discount_value') || 0);
    if (code.length < 2 || discount_value <= 0) {
      showToast('Valid coupon code and positive discount value are required', 'error');
      return;
    }
    if (discount_type === 'percent' && discount_value > 100) {
      showToast('Percentage discount cannot exceed 100%', 'error');
      return;
    }

    const maxDiscountRaw = String(fd.get('max_discount_amount') || '').trim();
    const max_discount_amount = maxDiscountRaw ? Number(maxDiscountRaw) : null;
    if (max_discount_amount !== null && (!Number.isFinite(max_discount_amount) || max_discount_amount <= 0)) {
      showToast('Max discount cap must be greater than 0', 'error');
      return;
    }

    const validFromRaw = String(fd.get('valid_from') || '').trim();
    const validUntilRaw = String(fd.get('valid_until') || '').trim();
    if (validFromRaw && validUntilRaw && new Date(validFromRaw) >= new Date(validUntilRaw)) {
      showToast('Valid Until date must be strictly after Valid From date', 'error');
      return;
    }

    const valid_from = toMysqlDatetime(validFromRaw);
    const valid_until = toMysqlDatetime(validUntilRaw);

    const payload = {
      code,
      description: String(fd.get('description') || '').trim() || null,
      discount_type,
      discount_value,
      min_order_amount: Number(fd.get('min_order_amount') || 0),
      max_discount_amount,
      usage_limit: parseInt(String(fd.get('usage_limit') || '0'), 10) || 0,
      valid_from,
      valid_until,
      expires_at: valid_until,
      enabled: fd.get('enabled') === 'on',
    };

    setSaving(true);
    try {
      if (editing?.id) {
        await cmsApiService.updateDoc('coupons', editing.id, payload);
      } else {
        await cmsApiService.addDoc('coupons', payload);
      }
      showToast('Coupon saved!', 'success');
      setEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save coupon', 'error');
    } finally {
      setSaving(false);
    }
  };

  const toDatetimeLocal = (raw?: string | null) => {
    if (!raw) return '';
    const d = new Date(raw);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  return (
    <div className="space-y-6 font-sans">
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 flex items-center gap-2.5">
            <Ticket className="text-[#2563EB] shrink-0" size={22} />
            <span>Coupons & Offers ({coupons.length})</span>
          </h3>
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mt-1">
            Create & manage promo codes with percentage or fixed discounts
          </p>
        </div>
        <Button variant="primary" size="md" leftIcon={<Plus size={16} />} onClick={() => setEditing({ discountType: 'fixed', enabled: true, minAmount: 0, usageLimit: 0 })}>
          Add Coupon
        </Button>
      </div>

      {coupons.length === 0 ? (
        <EmptyState
          icon={<Ticket size={24} />}
          title="No promo coupons yet"
          description="Create a discount code for seasonal campaigns or loyal buyers."
          actionLabel="Add Coupon"
          onAction={() => setEditing({ discountType: 'fixed', enabled: true, minAmount: 0, usageLimit: 0 })}
        />
      ) : (
        <div className="space-y-3">
          {coupons.map((c) => (
            <div key={c.id} className="card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono font-black text-base text-[#2563EB]">{c.code}</span>
                  <Badge variant={c.enabled ? 'success' : 'neutral'} pill>
                    {c.enabled ? 'Active' : 'Disabled'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {c.discountType === 'percent' ? `${c.discount}% OFF` : `৳${c.discount} OFF`}
                  {c.maxDiscountAmount ? ` (Max ৳${c.maxDiscountAmount})` : ''} • Min Order: ৳{c.minAmount} • Used: {c.usedCount}/{c.usageLimit || '∞'}
                  {(c.validFrom || c.validUntil || c.expiry) && (
                    <>
                      {' • '}
                      {c.validFrom ? `From: ${new Date(c.validFrom).toLocaleDateString()}` : ''}
                      {c.validFrom && (c.validUntil || c.expiry) ? ' → ' : ''}
                      {(c.validUntil || c.expiry) ? `Until: ${new Date(c.validUntil || c.expiry).toLocaleDateString()}` : ''}
                    </>
                  )}
                </p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <IconButton variant="outline" size="sm" aria-label={`Edit coupon ${c.code}`} onClick={() => setEditing(c)}>
                  <Edit2 size={14} />
                </IconButton>
                <IconButton
                  variant="outline"
                  size="sm"
                  aria-label={`Delete coupon ${c.code}`}
                  onClick={() => {
                    const runDelete = () => cmsApiService.deleteDoc('coupons', c.id).catch((e) => showToast(e?.message || 'Delete failed', 'error'));
                    if (askConfirm) {
                      askConfirm({ title: 'Delete Coupon?', message: `Remove coupon "${c.code}"?`, onConfirm: runDelete });
                    } else {
                      runDelete();
                    }
                  }}
                  className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 size={14} />
                </IconButton>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Coupon' : 'Create Coupon'}
        icon={<Ticket size={18} />}
        size="lg"
        zIndexClass="z-[350]"
      >
        {editing && (
          <form onSubmit={handleSave} className="space-y-4">
            <FormInput label="Promo Code" name="code" defaultValue={editing.code} required placeholder="ALPHA10" />
            <FormInput label="Description" name="description" defaultValue={editing.description} placeholder="10% discount on orders over ৳2000" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormSelect label="Discount Type" name="discount_type" defaultValue={editing.discountType || 'fixed'}>
                <option value="fixed">Fixed (৳)</option>
                <option value="percent">Percentage (%)</option>
              </FormSelect>
              <FormInput label="Discount Value" name="discount_value" type="number" step="0.01" min={0.01} defaultValue={editing.discount ?? 100} required />
              <FormInput label="Min Order Amount (৳)" name="min_order_amount" type="number" min={0} defaultValue={editing.minAmount ?? 0} />
              <FormInput label="Max Discount Cap (৳)" name="max_discount_amount" type="number" step="0.01" min={0.01} defaultValue={editing.maxDiscountAmount ?? ''} placeholder="Optional" />
              <FormInput label="Usage Limit (0 = unlimited)" name="usage_limit" type="number" min={0} defaultValue={editing.usageLimit ?? 0} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormInput label="Valid From (Optional)" name="valid_from" type="datetime-local" defaultValue={toDatetimeLocal(editing.validFrom)} />
              <FormInput label="Valid Until / Expiry (Optional)" name="valid_until" type="datetime-local" defaultValue={toDatetimeLocal(editing.validUntil || editing.expiry)} />
            </div>
            <FormCheckbox name="enabled" label="Enabled" defaultChecked={editing.enabled !== false} />
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" variant="primary" size="md" loading={saving} loadingText="Saving..." leftIcon={<Save size={15} />}>
                Save Coupon
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
