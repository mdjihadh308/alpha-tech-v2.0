import { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Save,
  Upload,
  Clock,
  Cpu,
  ArrowUp,
  ArrowDown,
  Sparkles,
  FileText,
  Database,
  Award,
  Download,
  Search,
  Navigation,
  Star,
  Layers,
  Eye,
  EyeOff,
  Power,
} from 'lucide-react';
import { cmsApiService } from '@/services/cmsApiService';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { useStoreData } from '@/context/StoreDataContext';
import SafeImage from '@/components/common/SafeImage';
import { mapBrand, mapCategory } from '@/lib/mappers';
import { uploadImageFile } from '@/lib/uploadClient';
import { apiFetch } from '@/lib/apiClient';
import { sanitizeGlobalSiteConfigForSave } from '@/utils/settingsSanitizer';
import { DEFAULT_SITE_CONFIG } from '@/lib/siteDefaults';
import { DynamicLucideIcon, NAV_ICON_OPTIONS } from '@/lib/lucideIconMap';
import {
  Button,
  IconButton,
  FormInput,
  FormSelect,
  FormTextarea,
  FormCheckbox,
  Modal,
  EmptyState,
} from '@/components/ui';
import {
  Brand,
  Category,
  CategoryNavConfig,
  NavMenuItem,
  SiteConfig,
} from '@/types';

export interface ConfirmPromptOptions {
  title: string;
  message: string;
  onConfirm: () => Promise<void> | void;
}

export type AskConfirmFn = (opts: ConfirmPromptOptions) => void;

export const isImageUrlLike = (val?: string) =>
  typeof val === 'string' &&
  (/^(https?:\/\/|\/)/i.test(val.trim()) || val.trim().length > 20) &&
  !val.trim().startsWith('data:');

async function mergeGlobalSiteConfig(
  partial: Partial<Omit<SiteConfig, 'navigation'>> & {
    navigation?: Partial<NonNullable<SiteConfig['navigation']>>;
  }
) {
  const existing = sanitizeGlobalSiteConfigForSave(
    (await cmsApiService.getDoc<SiteConfig>('siteConfig', 'global')) || {}
  );
  const mergedNavigation = partial.navigation
    ? {
        items:
          partial.navigation.items !== undefined
            ? partial.navigation.items
            : existing.navigation?.items || [],
        categorySettings:
          partial.navigation.categorySettings !== undefined
            ? partial.navigation.categorySettings
            : existing.navigation?.categorySettings,
      }
    : existing.navigation;

  const next = sanitizeGlobalSiteConfigForSave({
    ...existing,
    ...partial,
    ...(mergedNavigation ? { navigation: mergedNavigation } : {}),
  });
  await cmsApiService.upsertDoc('siteConfig', 'global', next);
  window.dispatchEvent(new CustomEvent('site-config-updated', { detail: next }));
}

/* ============================================================================
   1. BRAND MANAGER (brands collection)
   ============================================================================ */
export function BrandManager({ askConfirm }: { askConfirm: AskConfirmFn }) {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [editing, setEditing] = useState<Partial<Brand> | null>(null);
  const [logoValue, setLogoValue] = useState('');
  const [logoPublicId, setLogoPublicId] = useState('');
  const [colorValue, setColorValue] = useState('#2563EB');
  const [brandEnabled, setBrandEnabled] = useState(true);
  const [selectedSubcategoryIds, setSelectedSubcategoryIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const { language } = useLanguage();
  const { showToast } = useToast();

  useEffect(() => {
    const unsubBrands = cmsApiService.subscribeCollection<any>(
      'brands',
      (items) => {
        const mapped = items.map(mapBrand);
        setBrands([...mapped].sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99)));
      },
      { includeDisabled: true }
    );
    const unsubCats = cmsApiService.subscribeCollection<any>(
      'categories',
      (items) => {
        setCategories(items.map(mapCategory));
      },
      { includeDisabled: true }
    );
    return () => {
      unsubBrands();
      unsubCats();
    };
  }, []);

  useEffect(() => {
    setLogoValue(editing?.logo || '');
    setLogoPublicId((editing as any)?.cloudinary_public_id || '');
    setColorValue(editing?.color || '#2563EB');
    setBrandEnabled(editing?.enabled !== false);
    setSelectedSubcategoryIds(editing?.subcategoryIds || []);
  }, [editing]);

  useEffect(() => {
    if (!editing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditing(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing]);

  const handleUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file, 'brands');
      setLogoValue(uploaded.url);
      setLogoPublicId(uploaded.public_id);
      showToast(language === 'en' ? 'Brand logo uploaded!' : 'ব্র্যান্ড লোগো আপলোড হয়েছে!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const name = String(formData.get('name') || '').trim();
    const logoUrl = logoValue.trim();
    if (!name) {
      showToast(language === 'en' ? 'Brand name is required' : 'ব্র্যান্ডের নাম আবশ্যক', 'error');
      return;
    }
    if (!logoUrl || logoUrl.startsWith('data:') || logoUrl.length > 512) {
      showToast(language === 'en' ? 'Please provide or upload a valid logo URL (max 512 chars)' : 'সঠিক লোগো ইউআরএল দিন বা আপলোড করুন', 'error');
      return;
    }

    const generatedSlug =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `brand-${Date.now()}`;
    const slug = String((editing as any)?.slug || generatedSlug).trim();

    setSaving(true);
    try {
      const payload = {
        name,
        name_bn: String(formData.get('name_bn') || '').trim() || null,
        slug,
        tagline: String(formData.get('tagline') || '').trim() || null,
        tagline_bn: String(formData.get('tagline_bn') || '').trim() || null,
        category_label: String(formData.get('category') || '').trim() || null,
        popular_item: String(formData.get('popularItem') || '').trim() || null,
        popular_item_bn: String(formData.get('popularItem_bn') || '').trim() || null,
        logo_url: logoUrl,
        cloudinary_public_id: logoPublicId || null,
        color: colorValue || '#2563EB',
        display_order: parseInt(String(formData.get('order') || '0'), 10) || brands.length + 1,
        enabled: brandEnabled,
        subcategory_ids: selectedSubcategoryIds,
      };

      if (editing?.id) {
        await cmsApiService.updateDoc('brands', editing.id, payload);
      } else {
        await cmsApiService.addDoc('brands', payload);
      }
      showToast(language === 'en' ? 'Brand saved successfully!' : 'ব্র্যান্ড সফলভাবে সেভ হয়েছে!', 'success');
      setEditing(null);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save brand', 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = brands.filter((b) =>
    `${b.name} ${b.name_bn || ''} ${b.category || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className={`space-y-6 animate-in fade-in duration-500 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Award className="text-[#2563EB] shrink-0" size={22} />
            <span>{language === 'en' ? 'Authorized Brands Showcase' : 'অনুমোদিত ব্র্যান্ড ম্যানেজমেন্ট'}</span>
          </h2>
          <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wider mt-1">
            {language === 'en' ? 'Manage partner brands, logos, taglines & filter options' : 'পার্টনার ব্র্যান্ড, লোগো ও ট্যাগলাইন পরিচালনা করুন'}
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus size={16} />}
          onClick={() => setEditing({ enabled: true, color: '#2563EB', order: brands.length + 1 })}
        >
          {language === 'en' ? 'Add Brand' : 'নতুন ব্র্যান্ড'}
        </Button>
      </div>

      <div className="card-surface p-4">
        <FormInput
          leftAdornment={<Search size={16} />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={language === 'en' ? 'Search partner brands...' : 'ব্র্যান্ড খুঁজুন...'}
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Award size={24} />}
          title={language === 'en' ? 'No partner brands found' : 'কোনো ব্র্যান্ড পাওয়া যায়নি'}
          description={language === 'en' ? 'Try another search query or add a new authorized partner brand.' : 'অন্য কিছু লিখে খুঁজুন অথবা নতুন ব্র্যান্ড যোগ করুন।'}
          actionLabel={language === 'en' ? 'Add Brand' : 'নতুন ব্র্যান্ড'}
          onAction={() => setEditing({ enabled: true, color: '#2563EB', order: brands.length + 1 })}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
          {filtered.map((brand) => (
            <div
              key={brand.id}
              className="card-surface p-5 hover:shadow-md transition-all flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="w-16 h-16 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-center p-2 overflow-hidden shrink-0">
                    {brand.logo && isImageUrlLike(brand.logo) ? (
                      <SafeImage
                        src={brand.logo}
                        alt={brand.name}
                        className="w-full h-full object-contain"
                        fallback={
                          <span className="text-xl font-black" style={{ color: brand.color || '#2563EB' }}>
                            {brand.name.slice(0, 2).toUpperCase()}
                          </span>
                        }
                      />
                    ) : (
                      <span className="text-xl font-black" style={{ color: brand.color || '#2563EB' }}>
                        {brand.name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => cmsApiService.updateDoc('brands', brand.id, { enabled: brand.enabled === false })}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                      brand.enabled !== false
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                        : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    {brand.enabled !== false ? (language === 'en' ? 'Active' : 'সক্রিয়') : (language === 'en' ? 'Hidden' : 'লুকানো')}
                  </button>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900 truncate">{brand.name}</h3>
                {brand.name_bn && <p className="text-xs font-bold text-[#2563EB] font-bn truncate">{brand.name_bn}</p>}
                <p className="text-xs text-slate-500 mt-1 line-clamp-1">{brand.category || 'Hardware Partner'}</p>
                <p className="text-[11px] font-semibold text-slate-400 mt-1 line-clamp-1">
                  {brand.popularItem ? `${brand.popularItem} • ` : ''}
                  {brand.subcategoryIds?.length || 0} {language === 'en' ? 'subcategories' : 'সাব-ক্যাটাগরি'}
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-3.5 h-3.5 rounded-full border border-slate-200" style={{ backgroundColor: brand.color || '#2563EB' }} />
                  <span className="text-[11px] font-bold text-slate-400 tabular-nums">#{brand.order || 0}</span>
                </div>
                <div className="flex gap-1.5">
                  <IconButton
                    variant="outline"
                    size="sm"
                    aria-label={`Edit ${brand.name}`}
                    onClick={() => setEditing(brand)}
                  >
                    <Edit2 size={14} />
                  </IconButton>
                  <IconButton
                    variant="outline"
                    size="sm"
                    aria-label={`Delete ${brand.name}`}
                    onClick={() =>
                      askConfirm({
                        title: language === 'en' ? 'Delete Brand?' : 'ব্র্যান্ড মুছবেন?',
                        message: language === 'en'
                          ? `Remove "${brand.name}" permanently?`
                          : `"${brand.name}" স্থায়ীভাবে মুছে ফেলবেন?`,
                        onConfirm: () => cmsApiService.deleteDoc('brands', brand.id),
                      })
                    }
                    className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 size={14} />
                  </IconButton>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? (language === 'en' ? 'Edit Brand' : 'ব্র্যান্ড সম্পাদনা') : (language === 'en' ? 'New Partner Brand' : 'নতুন ব্র্যান্ড')}
        icon={<Award size={18} />}
        size="2xl"
        zIndexClass="z-[300]"
      >
        {editing && (
          <form onSubmit={save} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormInput label="Brand Name (EN)" name="name" defaultValue={editing.name} required />
              <FormInput label="Brand Name (BN)" name="name_bn" defaultValue={editing.name_bn} />
              <FormInput label="Tagline (EN)" name="tagline" defaultValue={editing.tagline} />
              <FormInput label="Tagline (BN)" name="tagline_bn" defaultValue={editing.tagline_bn} />
              <FormInput label="Category Focus" name="category" defaultValue={editing.category} />
              <FormInput label="Order Index" name="order" type="number" defaultValue={editing.order ?? brands.length + 1} />
              <FormInput label="Flagship Series (EN)" name="popularItem" defaultValue={editing.popularItem} />
              <FormInput label="Flagship Series (BN)" name="popularItem_bn" defaultValue={editing.popularItem_bn} />
            </div>

            <div className="space-y-2.5">
              <label className="input-label">
                {language === 'en' ? 'Brand Logo (Upload or URL)' : 'ব্র্যান্ড লোগো (আপলোড বা ইউআরএল)'}
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <FormInput
                  containerClassName="flex-1"
                  value={logoValue}
                  onChange={(e) => setLogoValue(e.target.value)}
                  placeholder="https://... or upload logo"
                />
                <Button
                  variant="primary"
                  size="md"
                  loading={uploading}
                  loadingText={language === 'en' ? 'Uploading...' : 'আপলোড...'}
                  leftIcon={<Upload size={15} />}
                  onClick={() => fileRef.current?.click()}
                >
                  {language === 'en' ? 'Upload' : 'আপলোড'}
                </Button>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleUpload} />
              </div>
              {logoValue && isImageUrlLike(logoValue) && (
                <div className="h-20 bg-slate-50 rounded-xl border border-slate-100 flex items-center justify-center p-2">
                  <SafeImage src={logoValue} alt="Brand logo" className="h-full object-contain" fallbackIconSize={24} />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="input-label">Accent Color</label>
                <input
                  type="color"
                  value={colorValue}
                  onChange={(e) => setColorValue(e.target.value)}
                  className="w-11 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
                />
                <FormInput
                  containerClassName="w-36"
                  controlSize="sm"
                  type="text"
                  value={colorValue}
                  onChange={(e) => setColorValue(e.target.value)}
                  className="font-mono"
                />
              </div>
              <FormCheckbox
                label={language === 'en' ? 'Active on Storefront & Menus' : 'স্টোরফ্রন্ট ও মেনুতে সক্রিয়'}
                checked={brandEnabled}
                onChange={(e) => setBrandEnabled(e.target.checked)}
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="input-label">
                  {language === 'en' ? 'Assign to Subcategories (Nested Dropdown)' : 'সাব-ক্যাটাগরিতে যুক্ত করুন'}
                </label>
                <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                  {selectedSubcategoryIds.length} selected
                </span>
              </div>
              <div className="max-h-52 overflow-y-auto rounded-2xl border border-slate-200/80 bg-slate-50 p-3 space-y-3">
                {categories.filter((c) => (c.subcategoryItems || []).length > 0).length === 0 ? (
                  <p className="text-xs text-slate-400">No subcategories found. Add subcategories in Categories Manager first.</p>
                ) : (
                  categories
                    .filter((c) => (c.subcategoryItems || []).length > 0)
                    .map((cat) => (
                      <div key={cat.id} className="space-y-1.5">
                        <p className="text-[11px] font-black uppercase tracking-wider text-slate-500">{cat.name}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {(cat.subcategoryItems || []).map((sub) => {
                            const active = selectedSubcategoryIds.includes(sub.id);
                            return (
                              <button
                                key={sub.id}
                                type="button"
                                onClick={() =>
                                  setSelectedSubcategoryIds((prev) =>
                                    prev.includes(sub.id) ? prev.filter((id) => id !== sub.id) : [...prev, sub.id]
                                  )
                                }
                                className={`h-7 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-[#2563EB]'
                                }`}
                              >
                                {sub.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-4 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={() => setEditing(null)}>
                {language === 'en' ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button type="submit" variant="primary" size="md" loading={saving} loadingText="Saving..." leftIcon={<Save size={16} />}>
                {language === 'en' ? 'Save Brand' : 'সেভ করুন'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================================
   2. NAVIGATION MANAGER
   ============================================================================ */
const NAV_ACTIONS: { value: NavMenuItem['action']; label: string }[] = [
  { value: 'home', label: 'Home Page' },
  { value: 'all-products', label: 'Shop / All Products Catalog' },
  { value: 'daily-deals', label: 'Daily Deals Page' },
  { value: 'new-arrivals', label: 'New Arrivals Page' },
  { value: 'flash-sale', label: 'Flash Sale Page' },
  { value: 'scroll-brands', label: 'Scroll to Brands Showcase' },
];

export function NavigationManager({ askConfirm }: { askConfirm: AskConfirmFn }) {
  const { siteConfig } = useStoreData();
  const [items, setItems] = useState<NavMenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categorySettings, setCategorySettings] = useState<Record<string, CategoryNavConfig>>({});
  const [editing, setEditing] = useState<Partial<NavMenuItem> | null>(null);
  const [modalIcon, setModalIcon] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [savingCatId, setSavingCatId] = useState<string | null>(null);
  const { language } = useLanguage();
  const { showToast } = useToast();

  useEffect(() => {
    const raw = siteConfig.navigation?.items || DEFAULT_SITE_CONFIG.navigation?.items || [];
    const cleaned = raw.filter(
      (item) => (item.action as string) !== 'all-categories' && (item.action as string) !== 'categories-dropdown'
    );
    setItems([...cleaned].sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99)));
    setCategorySettings(siteConfig.navigation?.categorySettings || {});
  }, [siteConfig.navigation]);

  useEffect(() => {
    return cmsApiService.subscribeCollection<any>(
      'categories',
      (rawCats) => {
        const mapped = rawCats.map(mapCategory);
        mapped.sort(
          (a, b) => Number(a.order ?? 99) - Number(b.order ?? 99) || a.name.localeCompare(b.name)
        );
        setCategories(mapped);
      },
      { includeDisabled: true }
    );
  }, []);

  useEffect(() => {
    if (editing) {
      setModalIcon(editing.icon || '');
    }
  }, [editing]);

  const persistItems = async (nextItems: NavMenuItem[], toastMsg?: string) => {
    setSaving(true);
    try {
      const normalized = nextItems.map((it, idx) => ({ ...it, order: idx + 1 }));
      await mergeGlobalSiteConfig({ navigation: { items: normalized } });
      setItems(normalized);
      showToast(toastMsg || (language === 'en' ? 'Navigation updated!' : 'নেভিগেশন আপডেট হয়েছে!'), 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save navigation', 'error');
    } finally {
      setSaving(false);
    }
  };

  const persistCategorySettings = async (
    nextSettings: Record<string, CategoryNavConfig>,
    catId: string,
    toastMsg?: string
  ) => {
    setSavingCatId(catId);
    try {
      await mergeGlobalSiteConfig({ navigation: { categorySettings: nextSettings } });
      setCategorySettings(nextSettings);
      showToast(
        toastMsg || (language === 'en' ? 'Category navigation settings saved!' : 'ক্যাটাগরি নেভিগেশন আপডেট হয়েছে!'),
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update category navigation settings', 'error');
    } finally {
      setSavingCatId(null);
    }
  };

  const getCategoryNavConfig = (cat: Category): CategoryNavConfig => {
    return categorySettings[cat.id] || (cat.slug ? categorySettings[cat.slug] : undefined) || {};
  };

  const updateCategoryNavConfig = async (cat: Category, patch: Partial<CategoryNavConfig>) => {
    const current = getCategoryNavConfig(cat);
    const nextEntry: CategoryNavConfig = {
      showInNav: patch.showInNav !== undefined ? patch.showInNav : current.showInNav !== false,
      icon: patch.icon !== undefined ? patch.icon : current.icon || '',
    };
    const nextSettings: Record<string, CategoryNavConfig> = {
      ...categorySettings,
      [cat.id]: nextEntry,
    };
    await persistCategorySettings(nextSettings, cat.id);
  };

  const toggleCategoryActive = async (cat: Category) => {
    setSavingCatId(cat.id);
    const nextEnabled = !(cat.enabled !== false);
    try {
      await cmsApiService.updateDoc('categories', cat.id, { enabled: nextEnabled });
      setCategories((prev) => prev.map((c) => (c.id === cat.id ? { ...c, enabled: nextEnabled } : c)));
      showToast(
        nextEnabled
          ? language === 'en' ? `${cat.name} activated` : `${cat.name} সক্রিয় করা হয়েছে`
          : language === 'en' ? `${cat.name} deactivated` : `${cat.name} নিষ্ক্রিয় করা হয়েছে`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update category status', 'error');
    } finally {
      setSavingCatId(null);
    }
  };

  const moveCategoryOrder = async (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(idx, 1);
    copy.splice(targetIdx, 0, moved);
    const reordered = copy.map((c, index) => ({ ...c, order: index + 1 }));
    setCategories(reordered);

    const swappedA = reordered[idx];
    const swappedB = reordered[targetIdx];
    setSavingCatId(moved.id);
    try {
      await Promise.all([
        cmsApiService.updateDoc('categories', swappedA.id, { display_order: swappedA.order }),
        cmsApiService.updateDoc('categories', swappedB.id, { display_order: swappedB.order }),
      ]);
      showToast(language === 'en' ? 'Category order updated!' : 'ক্যাটাগরির ক্রম আপডেট হয়েছে!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to reorder categories', 'error');
    } finally {
      setSavingCatId(null);
    }
  };

  const moveItem = async (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    await persistItems(copy);
  };

  const handleSaveItem = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const label = String(formData.get('label') || '').trim();
    const label_bn = String(formData.get('label_bn') || '').trim();
    const action = String(formData.get('action') || 'home') as NavMenuItem['action'];
    const icon = modalIcon.trim();
    if (!label) {
      showToast(language === 'en' ? 'Label is required' : 'লেবেল আবশ্যক', 'error');
      return;
    }

    if (editing?.id) {
      const next = items.map((it) =>
        it.id === editing.id ? { ...it, label, label_bn: label_bn || label, action, icon } : it
      );
      await persistItems(next);
    } else {
      const newItem: NavMenuItem = {
        id: `nav-${Date.now()}`,
        label,
        label_bn: label_bn || label,
        action,
        icon,
        enabled: true,
        order: items.length + 1
      };
      await persistItems([...items, newItem]);
    }
    setEditing(null);
  };

  return (
    <div className={`space-y-6 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Navigation className="text-[#2563EB] shrink-0" size={22} />
            <span>{language === 'en' ? 'Navigation & Nested Dropdowns' : 'নেভিগেশন ও ড্রপডাউন মেনু'}</span>
          </h2>
          <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wider mt-1">
            {language === 'en'
              ? 'Control navbar links, category dropdown visibility, order, active status & icons'
              : 'হেডার নেভবার লিংক, ক্যাটাগরি দৃশ্যমানতা, ক্রম, সক্রিয়তা ও আইকন নিয়ন্ত্রণ করুন'}
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus size={16} />}
          onClick={() => setEditing({ action: 'all-products', icon: 'storefront', enabled: true })}
        >
          {language === 'en' ? 'Add Menu Link' : 'নতুন মেনু লিংক'}
        </Button>
      </div>

      {/* Category Navigation & Dropdown Controls */}
      <section className="card-surface overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Layers className="text-[#2563EB] shrink-0" size={18} />
            <div>
              <h3 className="font-display text-base font-bold text-slate-900">
                {language === 'en' ? 'Category Navigation & Dropdown Controls' : 'ক্যাটাগরি নেভিগেশন ও ড্রপডাউন নিয়ন্ত্রণ'}
              </h3>
              <p className="text-xs text-slate-500">
                {language === 'en'
                  ? 'Active categories appear dynamically after Home & Shop in this exact order.'
                  : 'সক্রিয় ক্যাটাগরিগুলো Home ও Shop-এর পরে এই ক্রমেই নেভবারে প্রদর্শিত হবে।'}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
            {categories.filter((c) => c.enabled !== false && getCategoryNavConfig(c).showInNav !== false).length} / {categories.length} {language === 'en' ? 'in navbar' : 'নেভবারে'}
          </span>
        </div>

        {categories.length === 0 ? (
          <div className="p-6 text-center text-sm text-slate-500">
            {language === 'en'
              ? 'No categories found in MySQL yet. Create categories under Catalog > Categories.'
              : 'কোনো ক্যাটাগরি পাওয়া যায়নি।'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {categories.map((cat, idx) => {
              const navCfg = getCategoryNavConfig(cat);
              const isVisibleInNav = navCfg.showInNav !== false;
              const isActive = cat.enabled !== false;
              const subCount = cat.subcategoryItems?.length || cat.subcategories?.length || 0;
              const isBusy = savingCatId === cat.id;

              return (
                <div
                  key={cat.id}
                  className="p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-md bg-slate-100 text-slate-600 text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                      #{cat.order ?? idx + 1}
                    </span>
                    <div className="w-9 h-9 rounded-md bg-slate-50 border border-slate-200 text-[#2563EB] flex items-center justify-center shrink-0">
                      {navCfg.icon ? (
                        <DynamicLucideIcon name={navCfg.icon} size={18} />
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400">—</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-bold text-sm truncate ${isActive ? 'text-slate-900' : 'text-slate-400 line-through'}`}>
                          {cat.name}
                        </span>
                        {cat.name_bn && cat.name_bn !== cat.name && (
                          <span className="text-xs font-semibold text-slate-500 font-bn truncate">
                            / {cat.name_bn}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {subCount} {language === 'en' ? 'subcategories' : 'সাব-ক্যাটাগরি'} •{' '}
                        {isActive ? (language === 'en' ? 'Active in Catalog' : 'ক্যাটালগে সক্রিয়') : (language === 'en' ? 'Inactive' : 'নিষ্ক্রিয়')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center flex-wrap gap-2 self-end lg:self-center shrink-0">
                    <select
                      aria-label={`Icon for ${cat.name}`}
                      value={navCfg.icon || ''}
                      disabled={isBusy}
                      onChange={(e) => updateCategoryNavConfig(cat, { icon: e.target.value })}
                      className="h-9 px-2.5 rounded-md border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-[#2563EB] disabled:opacity-50"
                    >
                      {NAV_ICON_OPTIONS.map((opt) => (
                        <option key={opt.value || 'none'} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <IconButton
                      variant="outline"
                      size="sm"
                      disabled={idx === 0 || isBusy}
                      onClick={() => moveCategoryOrder(idx, -1)}
                      aria-label={`Move ${cat.name} up`}
                      title="Move Up"
                    >
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton
                      variant="outline"
                      size="sm"
                      disabled={idx === categories.length - 1 || isBusy}
                      onClick={() => moveCategoryOrder(idx, 1)}
                      aria-label={`Move ${cat.name} down`}
                      title="Move Down"
                    >
                      <ArrowDown size={14} />
                    </IconButton>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => updateCategoryNavConfig(cat, { showInNav: !isVisibleInNav })}
                      className={`h-9 px-3 rounded-md text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                        isVisibleInNav
                          ? 'bg-blue-50 text-[#2563EB] border-blue-200 hover:bg-blue-100'
                          : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {isVisibleInNav ? <Eye size={13} /> : <EyeOff size={13} />}
                      <span>{isVisibleInNav ? (language === 'en' ? 'In Navbar' : 'নেভবারে আছে') : (language === 'en' ? 'Hidden in Nav' : 'নেভবারে লুকানো')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => toggleCategoryActive(cat)}
                      className={`h-9 px-3 rounded-md text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                      }`}
                    >
                      <Power size={13} />
                      <span>{isActive ? (language === 'en' ? 'Active' : 'সক্রিয়') : (language === 'en' ? 'Inactive' : 'নিষ্ক্রিয়')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Top Bar Links (Home, Shop, Flash Sale, etc.) */}
      <div className="card-surface divide-y divide-slate-100 overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100">
          <h3 className="font-display text-base font-bold text-slate-900">
            {language === 'en' ? 'Top Bar Custom & Utility Links' : 'নেভবার ইউটিলিটি লিংক'}
          </h3>
        </div>
        {items.map((item, idx) => (
          <div key={item.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-md bg-sky-50 text-[#2563EB] border border-sky-100 flex items-center justify-center shrink-0">
                {item.icon ? <DynamicLucideIcon name={item.icon} size={18} /> : <span className="text-xs text-slate-400">—</span>}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-extrabold text-slate-900 text-base truncate">{item.label}</span>
                  <span className="text-xs font-bold text-[#2563EB] font-bn truncate">/ {item.label_bn}</span>
                </div>
                <p className="text-[11px] font-semibold text-slate-400 mt-0.5 truncate">
                  Action: <span className="text-slate-600 font-mono">{item.action}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5 self-end sm:self-center shrink-0">
              <IconButton
                variant="outline"
                size="sm"
                disabled={idx === 0 || saving}
                onClick={() => moveItem(idx, -1)}
                aria-label={`Move ${item.label} up`}
                title="Move Up"
              >
                <ArrowUp size={14} />
              </IconButton>
              <IconButton
                variant="outline"
                size="sm"
                disabled={idx === items.length - 1 || saving}
                onClick={() => moveItem(idx, 1)}
                aria-label={`Move ${item.label} down`}
                title="Move Down"
              >
                <ArrowDown size={14} />
              </IconButton>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  const next = items.map((it) => (it.id === item.id ? { ...it, enabled: !it.enabled } : it));
                  persistItems(next);
                }}
                className={`h-9 px-3 rounded-md text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                  item.enabled
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                }`}
              >
                {item.enabled ? (language === 'en' ? 'Visible' : 'দৃশ্যমান') : (language === 'en' ? 'Hidden' : 'লুকানো')}
              </button>
              <IconButton
                variant="outline"
                size="sm"
                aria-label={`Edit ${item.label}`}
                onClick={() => setEditing(item)}
              >
                <Edit2 size={14} />
              </IconButton>
              <IconButton
                variant="outline"
                size="sm"
                aria-label={`Delete ${item.label}`}
                onClick={() =>
                  askConfirm({
                    title: language === 'en' ? 'Delete Menu Item?' : 'মেনু আইটেম মুছবেন?',
                    message: language === 'en' ? `Remove "${item.label}" from top navigation?` : `"${item.label}" মেনু থেকে মুছে ফেলবেন?`,
                    onConfirm: () => persistItems(items.filter((it) => it.id !== item.id)),
                  })
                }
                className="hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <Trash2 size={14} />
              </IconButton>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? 'Edit Navigation Item' : 'Add Navigation Item'}
        icon={<Navigation size={18} />}
        size="md"
        zIndexClass="z-[300]"
      >
        {editing && (
          <form onSubmit={handleSaveItem} className="space-y-4">
            <FormInput label="Label (EN)" name="label" defaultValue={editing.label} required />
            <FormInput label="Label (BN)" name="label_bn" defaultValue={editing.label_bn} />
            <FormSelect label="Navigation Target Action" name="action" defaultValue={editing.action || 'home'}>
              {NAV_ACTIONS.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </FormSelect>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                {language === 'en' ? 'Optional Icon (Lucide)' : 'ঐচ্ছিক আইকন'}
              </label>
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-md bg-slate-50 border border-slate-200 text-[#2563EB] flex items-center justify-center shrink-0">
                  {modalIcon ? <DynamicLucideIcon name={modalIcon} size={18} /> : <span className="text-xs text-slate-400">—</span>}
                </div>
                <select
                  name="icon"
                  value={modalIcon}
                  onChange={(e) => setModalIcon(e.target.value)}
                  className="flex-1 h-10 px-3 rounded-md border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus:border-[#2563EB]"
                >
                  {NAV_ICON_OPTIONS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
              <Button variant="outline" size="md" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="md" loading={saving} loadingText="Saving..." leftIcon={<Save size={15} />}>
                Save Navigation Link
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

/* ============================================================================
   3. HOMEPAGE SECTIONS MANAGER
   ============================================================================ */
export function HomepageSectionsManager() {
  const { siteConfig } = useStoreData();
  const { language } = useLanguage();
  const { showToast } = useToast();
  const [savingSection, setSavingSection] = useState<string | null>(null);

  const [flashCfg, setFlashCfg] = useState(siteConfig.flashDealsConfig || DEFAULT_SITE_CONFIG.flashDealsConfig!);
  const [waCfg, setWaCfg] = useState(siteConfig.whatsappBanner || DEFAULT_SITE_CONFIG.whatsappBanner!);

  useEffect(() => {
    if (siteConfig.flashDealsConfig) setFlashCfg(siteConfig.flashDealsConfig);
    if (siteConfig.whatsappBanner) setWaCfg(siteConfig.whatsappBanner);
  }, [siteConfig]);

  const savePart = async (sectionKey: string, payload: Partial<SiteConfig>) => {
    setSavingSection(sectionKey);
    try {
      await mergeGlobalSiteConfig(payload);
      showToast(language === 'en' ? 'Section updated live!' : 'সেকশন সফলভাবে আপডেট হয়েছে!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Save failed', 'error');
    } finally {
      setSavingSection(null);
    }
  };

  const toDatetimeLocal = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  return (
    <div className={`space-y-6 max-w-5xl animate-in fade-in duration-500 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="admin-panel-card flex justify-between items-center">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Sparkles className="text-[#2563EB] shrink-0" size={22} />
            <span>{language === 'en' ? 'Homepage Sections & Campaigns' : 'হোমপেজ সেকশন ও ক্যাম্পেইন'}</span>
          </h2>
          <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wider mt-1">
            {language === 'en' ? 'Edit Flash Deals timer, Custom PC Builder presets, WhatsApp banner' : 'ফ্ল্যাশ ডিল, পিসি বিল্ডার ও হোয়াটসঅ্যাপ ব্যানার এডিট করুন'}
          </p>
        </div>
      </div>

      {/* A. Flash Deals Config */}
      <section className="admin-panel-card space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2.5">
            <Clock className="text-rose-500 shrink-0" size={20} />
            <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">Flash Tech Deals & Countdown</h3>
          </div>
          <FormCheckbox
            checked={flashCfg.enabled !== false}
            onChange={(e) => setFlashCfg({ ...flashCfg, enabled: e.target.checked })}
            label="Section Visible"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormInput label="Badge Text (EN)" value={flashCfg.badgeText} onChange={(e) => setFlashCfg({ ...flashCfg, badgeText: e.target.value })} />
          <FormInput label="Badge Text (BN)" value={flashCfg.badgeText_bn} onChange={(e) => setFlashCfg({ ...flashCfg, badgeText_bn: e.target.value })} />
          <FormInput label="Section Title (EN)" value={flashCfg.title} onChange={(e) => setFlashCfg({ ...flashCfg, title: e.target.value })} />
          <FormInput label="Section Title (BN)" value={flashCfg.title_bn} onChange={(e) => setFlashCfg({ ...flashCfg, title_bn: e.target.value })} />
          <FormInput label="Live Pill Label" value={flashCfg.liveBadge} onChange={(e) => setFlashCfg({ ...flashCfg, liveBadge: e.target.value })} />
          <FormInput
            label="Fallback Duration (Hours if no target timestamp)"
            type="number"
            value={flashCfg.fallbackHours ?? 8}
            onChange={(e) => setFlashCfg({ ...flashCfg, fallbackHours: Number(e.target.value) || 8 })}
          />
          <div className="md:col-span-2 flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
            <FormInput
              containerClassName="flex-1"
              label="Synced Countdown End Timestamp (Optional)"
              type="datetime-local"
              value={toDatetimeLocal(flashCfg.endTimestamp)}
              onChange={(e) =>
                setFlashCfg({
                  ...flashCfg,
                  endTimestamp: e.target.value ? new Date(e.target.value).toISOString() : '',
                })
              }
            />
            <div className="flex gap-2 shrink-0">
              <Button
                variant="outline"
                size="md"
                onClick={() =>
                  setFlashCfg({
                    ...flashCfg,
                    endTimestamp: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                  })
                }
                className="bg-sky-50/70 text-[#2563EB] border-sky-200 hover:bg-sky-100"
              >
                Set +24h From Now
              </Button>
              <Button
                variant="outline"
                size="md"
                onClick={() => setFlashCfg({ ...flashCfg, endTimestamp: '' })}
              >
                Clear
              </Button>
            </div>
          </div>
        </div>

        <Button
          variant="primary"
          size="md"
          loading={savingSection === 'flash'}
          loadingText="Saving..."
          leftIcon={<Save size={15} />}
          onClick={() => savePart('flash', { flashDealsConfig: flashCfg })}
        >
          Save Flash Deals Config
        </Button>
      </section>


      {/* C. WhatsApp Banner */}
      <section className="admin-panel-card space-y-6">
        <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">WhatsApp Banner & Support Banner</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormInput label="Heading (EN)" value={waCfg.title} onChange={(e) => setWaCfg({ ...waCfg, title: e.target.value })} />
          <FormInput label="Heading (BN)" value={waCfg.title_bn} onChange={(e) => setWaCfg({ ...waCfg, title_bn: e.target.value })} />
          <FormInput label="Description (EN)" value={waCfg.description} onChange={(e) => setWaCfg({ ...waCfg, description: e.target.value })} />
          <FormInput label="Description (BN)" value={waCfg.description_bn} onChange={(e) => setWaCfg({ ...waCfg, description_bn: e.target.value })} />
          <FormInput label="Button Label" value={waCfg.buttonText} onChange={(e) => setWaCfg({ ...waCfg, buttonText: e.target.value })} />
          <FormInput label="WhatsApp Number" value={waCfg.phone} onChange={(e) => setWaCfg({ ...waCfg, phone: e.target.value })} />
        </div>
        <Button
          variant="primary"
          size="md"
          loading={savingSection === 'wa'}
          loadingText="Saving..."
          leftIcon={<Save size={15} />}
          onClick={() => savePart('wa', { whatsappBanner: waCfg })}
        >
          Save WhatsApp Banner
        </Button>
      </section>
    </div>
  );
}

/* ============================================================================
   4. PAGES MANAGER
   ============================================================================ */
export function PagesManager() {
  const { siteConfig } = useStoreData();
  const [aboutText, setAboutText] = useState(siteConfig.aboutUsContent || 'Alpha Tech is Bangladesh\'s premier technology and computer hardware destination.');
  const [saving, setSaving] = useState(false);
  const { language } = useLanguage();
  const { showToast } = useToast();

  useEffect(() => {
    if (siteConfig.aboutUsContent) {
      setAboutText(siteConfig.aboutUsContent);
    }
  }, [siteConfig.aboutUsContent]);

  const handleSaveAbout = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await mergeGlobalSiteConfig({ aboutUsContent: aboutText } as any);
      showToast('About Us page updated successfully!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`space-y-6 max-w-4xl animate-in fade-in duration-500 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="admin-panel-card">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <FileText className="text-[#2563EB] shrink-0" size={22} />
          <span>About & Contact Pages Editor</span>
        </h2>
        <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wider mt-1">
          Customize store story and information pages
        </p>
      </div>

      <form onSubmit={handleSaveAbout} className="admin-panel-card space-y-5">
        <h3 className="font-display text-lg font-bold text-slate-900">About Us Content</h3>
        <FormTextarea
          label="Company Overview Story"
          rows={8}
          value={aboutText}
          onChange={(e) => setAboutText(e.target.value)}
        />
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={saving}
          loadingText="Saving..."
          leftIcon={<Save size={16} />}
        >
          Save About Content
        </Button>
      </form>
    </div>
  );
}

/* ============================================================================
   6. MIGRATION & BACKUP MANAGER
   ============================================================================ */
export function MigrationBackupManager({ askConfirm: _askConfirm }: { askConfirm: AskConfirmFn }) {
  const { language } = useLanguage();
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      const res = await apiFetch<any>('/api/admin/backup');
      const payload = res?.data ?? res;
      const data = JSON.stringify(payload, null, 2);
      const blob = new Blob([data], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `alpha-tech-mysql-migration-bundle-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(language === 'en' ? 'Database backup exported successfully!' : 'ডাটাবেজ ব্যাকআপ সফলভাবে এক্সপোর্ট হয়েছে!', 'success');
    } catch (err: any) {
      showToast(
        err?.message || (language === 'en' ? 'Backup export failed (Super Admin required).' : 'ব্যাকআপ এক্সপোর্ট ব্যর্থ হয়েছে।'),
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className={`space-y-6 max-w-4xl animate-in fade-in duration-500 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="admin-panel-card">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2.5">
          <Database className="text-[#2563EB] shrink-0" size={22} />
          <span>{language === 'en' ? 'MySQL Migration & Backup Center' : 'মাইগ্রেশন ও ব্যাকআপ সেন্টার'}</span>
        </h2>
        <p className="text-slate-500 text-[11px] font-bold uppercase tracking-wider mt-1">
          {language === 'en' ? 'Export complete project state for Node.js + Express + MySQL migration' : 'নোড.জেএস + মাইএসকিউএল মাইগ্রেশনের জন্য সম্পূর্ণ প্রজেক্ট স্টেট এক্সপোর্ট করুন'}
        </p>
      </div>

      <div className="admin-panel-card space-y-5">
        <h3 className="font-display text-lg font-bold text-slate-900">Database & CMS Export Bundle</h3>
        <p className="text-slate-500 text-sm leading-relaxed">
          This bundle contains all products, categories, brands, orders, customer records, and store settings exported directly from the backend database.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button
            variant="primary"
            size="lg"
            loading={exporting}
            loadingText={language === 'en' ? 'Exporting...' : 'এক্সপোর্ট হচ্ছে...'}
            leftIcon={<Download size={18} />}
            onClick={handleExport}
          >
            {language === 'en' ? 'Export MySQL JSON Bundle' : 'মাইএসকিউএল ব্যাকআপ ডাউনলোড করুন'}
          </Button>
        </div>
      </div>
    </div>
  );
}
