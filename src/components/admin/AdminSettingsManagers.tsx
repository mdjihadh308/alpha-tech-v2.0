import { useState, useEffect, useRef, ChangeEvent, FormEvent } from 'react';
import {
  Palette,
  MessageCircle,
  CreditCard,
  Settings as SettingsIcon,
  Save,
  Upload,
} from 'lucide-react';
import { cmsApiService } from '@/services/cmsApiService';
import { useToast } from '@/context/ToastContext';
import { useLogo } from '@/context/LogoContext';
import { useStoreData } from '@/context/StoreDataContext';
import { uploadImageFile } from '@/lib/uploadClient';
import { sanitizeGlobalSiteConfigForSave } from '@/utils/settingsSanitizer';
import { Button, FormInput, FormSelect, FormTextarea, FormCheckbox } from '@/components/ui';

/* ============================================================================
   2. LOGO & BRANDING SETTINGS MANAGER (site_settings: logo_settings)
   ============================================================================ */
export function LogoSettingsManager() {
  const { logoSettings, updateLogoSettings } = useLogo();
  const { showToast } = useToast();

  const [siteName, setSiteName] = useState(logoSettings.site_name || 'Alpha Tech');
  const [logoStatus, setLogoStatus] = useState<'enabled' | 'disabled'>(logoSettings.logo_status || 'enabled');
  const [logoUrl, setLogoUrl] = useState(logoSettings.logo_url || '');
  const [mobileLogoUrl, setMobileLogoUrl] = useState(logoSettings.mobile_logo_url || '');
  const [faviconUrl, setFaviconUrl] = useState(logoSettings.favicon_url || '');
  const [officeAddress, setOfficeAddress] = useState(logoSettings.office_address || logoSettings.address || '');
  const [phoneNumber, setPhoneNumber] = useState(logoSettings.phone_number || logoSettings.phone || '');
  const [supportEmail, setSupportEmail] = useState(logoSettings.support_email || logoSettings.email || '');
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const desktopRef = useRef<HTMLInputElement>(null);
  const mobileRef = useRef<HTMLInputElement>(null);
  const faviconRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSiteName(logoSettings.site_name || 'Alpha Tech');
    setLogoStatus(logoSettings.logo_status || 'enabled');
    setLogoUrl(logoSettings.logo_url || '');
    setMobileLogoUrl(logoSettings.mobile_logo_url || '');
    setFaviconUrl(logoSettings.favicon_url || '');
    setOfficeAddress(logoSettings.office_address || logoSettings.address || '');
    setPhoneNumber(logoSettings.phone_number || logoSettings.phone || '');
    setSupportEmail(logoSettings.support_email || logoSettings.email || '');
  }, [logoSettings]);

  const handleUploadAsset = async (
    e: ChangeEvent<HTMLInputElement>,
    field: 'desktop' | 'mobile' | 'favicon',
    setter: (url: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingField(field);
    try {
      const uploaded = await uploadImageFile(file, 'logo');
      setter(uploaded.url);
      showToast('Asset uploaded to Cloudinary!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed', 'error');
    } finally {
      setUploadingField(null);
      e.target.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    for (const candidate of [logoUrl, mobileLogoUrl, faviconUrl]) {
      if (candidate.trim().startsWith('data:') || candidate.trim().length > 512) {
        showToast('Logo URLs must be uploaded or external links under 512 chars', 'error');
        return;
      }
    }
    setSaving(true);
    try {
      await updateLogoSettings({
        site_name: siteName.trim() || 'Alpha Tech',
        logo_status: logoStatus,
        logo_url: logoUrl.trim(),
        mobile_logo_url: mobileLogoUrl.trim(),
        favicon_url: faviconUrl.trim(),
        office_address: officeAddress.trim(),
        phone_number: phoneNumber.trim(),
        support_email: supportEmail.trim(),
      });
      showToast('Branding & Logo settings saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save logo settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl font-sans">
      <div className="admin-panel-card">
        <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
          <Palette className="text-[#2563EB]" size={24} />
          Branding & Logos
        </h3>
        <p className="text-xs font-semibold text-slate-500 mt-1">
          Configure store name, header/mobile logos, favicon & corporate contact footer
        </p>
      </div>

      <form onSubmit={handleSave} className="admin-panel-card space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormInput
            label="Site Brand Name"
            value={siteName}
            onChange={(e) => setSiteName(e.target.value)}
            placeholder="Alpha Tech"
          />
          <FormSelect
            label="Logo Display Mode"
            value={logoStatus}
            onChange={(e) => setLogoStatus(e.target.value as 'enabled' | 'disabled')}
          >
            <option value="enabled">Image Logo Enabled</option>
            <option value="disabled">Icon Fallback Only</option>
          </FormSelect>
        </div>

        <UploadField
          label="Desktop Header Logo"
          value={logoUrl}
          onChange={setLogoUrl}
          uploading={uploadingField === 'desktop'}
          inputRef={desktopRef}
          onFileChange={(e) => handleUploadAsset(e, 'desktop', setLogoUrl)}
        />
        <UploadField
          label="Mobile Header Logo (Optional)"
          value={mobileLogoUrl}
          onChange={setMobileLogoUrl}
          uploading={uploadingField === 'mobile'}
          inputRef={mobileRef}
          onFileChange={(e) => handleUploadAsset(e, 'mobile', setMobileLogoUrl)}
        />
        <UploadField
          label="Browser Favicon"
          value={faviconUrl}
          onChange={setFaviconUrl}
          uploading={uploadingField === 'favicon'}
          inputRef={faviconRef}
          onFileChange={(e) => handleUploadAsset(e, 'favicon', setFaviconUrl)}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <FormInput label="Office Address" value={officeAddress} onChange={(e) => setOfficeAddress(e.target.value)} />
          <FormInput label="Contact Phone" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
          <FormInput label="Support Email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={Boolean(uploadingField)}
          loading={saving}
          loadingText="Saving..."
          leftIcon={<Save size={16} />}
        >
          Save Branding Settings
        </Button>
      </form>
    </div>
  );
}

/* ============================================================================
   3. WHATSAPP SETTINGS MANAGER (site_settings: whatsapp_settings)
   ============================================================================ */
export function WhatsAppSettingsManager() {
  const { showToast } = useToast();
  const [number, setNumber] = useState('01996321472');
  const [message, setMessage] = useState('Hello Alpha Tech! I have a question about your products.');
  const [tooltip, setTooltip] = useState('Chat with us on WhatsApp');
  const [enabled, setEnabled] = useState(true);
  const [position, setPosition] = useState<'bottom-right' | 'bottom-left'>('bottom-right');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    cmsApiService
      .getDoc<any>('whatsapp_settings', 'global')
      .then((data) => {
        if (!data || Object.keys(data).length === 0) return;
        if (data.whatsapp_number) setNumber(data.whatsapp_number);
        if (data.default_message) setMessage(data.default_message);
        if (data.tooltip_text) setTooltip(data.tooltip_text);
        if (data.button_status !== undefined) setEnabled(Boolean(data.button_status));
        if (data.button_position) setPosition(data.button_position);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        whatsapp_number: number.trim(),
        default_message: message.trim(),
        tooltip_text: tooltip.trim(),
        button_status: enabled,
        button_position: position,
        updated_at: new Date().toISOString(),
      };
      await cmsApiService.upsertDoc('whatsapp_settings', 'whatsapp_settings', payload);
      window.dispatchEvent(new CustomEvent('whatsapp-settings-updated', { detail: payload }));
      showToast('WhatsApp tunnel settings saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save WhatsApp settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl font-sans">
      <div className="admin-panel-card">
        <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
          <MessageCircle className="text-emerald-600" size={24} />
          WhatsApp Tunnel Settings
        </h3>
        <p className="text-xs font-semibold text-slate-500 mt-1">
          Configure floating live support button persisted in MySQL site_settings
        </p>
      </div>

      <form onSubmit={handleSave} className="admin-panel-card space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormInput
            label="WhatsApp Number"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
            placeholder="01996321472"
            required
          />
          <FormSelect
            label="Floating Position"
            value={position}
            onChange={(e) => setPosition(e.target.value as 'bottom-right' | 'bottom-left')}
          >
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
          </FormSelect>
        </div>

        <FormInput
          label="Hover Tooltip Text"
          value={tooltip}
          onChange={(e) => setTooltip(e.target.value)}
        />

        <FormTextarea
          label="Pre-filled Greeting Message"
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />

        <FormCheckbox
          checked={enabled}
          onChange={(e) => setEnabled(e.target.checked)}
          label="Show Floating WhatsApp Button on Storefront"
        />

        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={saving}
          loadingText="Saving..."
          leftIcon={<Save size={16} />}
        >
          Save WhatsApp Settings
        </Button>
      </form>
    </div>
  );
}

/* ============================================================================
   4. PAYMENT GATEWAY MANAGER (bKash / Nagad in site_settings global)
   ============================================================================ */
export function PaymentGatewayManager() {
  const { siteConfig } = useStoreData();
  const { showToast } = useToast();
  const [bkashNumber, setBkashNumber] = useState(siteConfig.bkashNumber || siteConfig.paymentSettings?.bkashNumber || '01996321472');
  const [bkashType, setBkashType] = useState(siteConfig.paymentSettings?.bkashType || 'Personal / Send Money');
  const [nagadNumber, setNagadNumber] = useState(siteConfig.nagadNumber || siteConfig.paymentSettings?.nagadNumber || '01996321472');
  const [nagadType, setNagadType] = useState(siteConfig.paymentSettings?.nagadType || 'Personal / Send Money');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setBkashNumber(siteConfig.paymentSettings?.bkashNumber || siteConfig.bkashNumber || siteConfig.topBar?.bkashNumber || '01996321472');
    setBkashType(siteConfig.paymentSettings?.bkashType || 'Personal / Send Money');
    setNagadNumber(siteConfig.paymentSettings?.nagadNumber || siteConfig.nagadNumber || siteConfig.topBar?.nagadNumber || '01996321472');
    setNagadType(siteConfig.paymentSettings?.nagadType || 'Personal / Send Money');
  }, [siteConfig]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const existing = sanitizeGlobalSiteConfigForSave(
        (await cmsApiService.getDoc<any>('siteConfig', 'global')) || {}
      );
      const safeTopBar = sanitizeGlobalSiteConfigForSave({ topBar: siteConfig.topBar }).topBar || {};
      const next = sanitizeGlobalSiteConfigForSave({
        ...existing,
        bkashNumber: bkashNumber.trim(),
        nagadNumber: nagadNumber.trim(),
        topBar: {
          ...(existing.topBar || safeTopBar),
          bkashNumber: bkashNumber.trim(),
          nagadNumber: nagadNumber.trim(),
        },
        paymentSettings: {
          ...(existing.paymentSettings || {}),
          bkashNumber: bkashNumber.trim(),
          bkashType: bkashType.trim(),
          nagadNumber: nagadNumber.trim(),
          nagadType: nagadType.trim(),
          updatedAt: new Date().toISOString(),
        },
      });
      await cmsApiService.upsertDoc('siteConfig', 'global', next);
      window.dispatchEvent(new CustomEvent('site-config-updated', { detail: next }));
      showToast('bKash & Nagad gateway numbers saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl font-sans">
      <div className="admin-panel-card">
        <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
          <CreditCard className="text-[#2563EB]" size={24} />
          bKash & Nagad Payment Gateways
        </h3>
        <p className="text-xs font-semibold text-slate-500 mt-1">
          Configure mobile wallet numbers shown during checkout
        </p>
      </div>

      <form onSubmit={handleSave} className="admin-panel-card space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormInput label="bKash Account Number" value={bkashNumber} onChange={(e) => setBkashNumber(e.target.value)} />
          <FormInput label="bKash Account Type" value={bkashType} onChange={(e) => setBkashType(e.target.value)} />
          <FormInput label="Nagad Account Number" value={nagadNumber} onChange={(e) => setNagadNumber(e.target.value)} />
          <FormInput label="Nagad Account Type" value={nagadType} onChange={(e) => setNagadType(e.target.value)} />
        </div>
        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={saving}
          loadingText="Saving..."
          leftIcon={<Save size={16} />}
        >
          Save Payment Settings
        </Button>
      </form>
    </div>
  );
}

/* ============================================================================
   5. STORE CONFIGURATION & OPENING NOTICE MANAGER (site_settings: global)
   ============================================================================ */
export function ConfigManager() {
  const { siteConfig } = useStoreData();
  const { showToast } = useToast();

  const [siteName, setSiteName] = useState(siteConfig.siteName || 'Alpha Tech');
  const [address, setAddress] = useState(siteConfig.address || '');
  const [phone, setPhone] = useState(siteConfig.topBar?.phone || siteConfig.footer?.phone || '');
  const [email, setEmail] = useState(siteConfig.footer?.email || '');
  const [freeShippingLimit, setFreeShippingLimit] = useState(
    String((siteConfig as any).free_delivery_min_amount ?? 0)
  );
  const [noticeEnabled, setNoticeEnabled] = useState(Boolean(siteConfig.openingNotice?.enabled));
  const [noticeTitle, setNoticeTitle] = useState(siteConfig.openingNotice?.title || '');
  const [noticeTitleBn, setNoticeTitleBn] = useState(siteConfig.openingNotice?.title_bn || '');
  const [noticeDesc, setNoticeDesc] = useState(siteConfig.openingNotice?.description || '');
  const [noticeDescBn, setNoticeDescBn] = useState(siteConfig.openingNotice?.description_bn || '');
  const [noticeButtonText, setNoticeButtonText] = useState(siteConfig.openingNotice?.buttonText || '');
  const [noticeButtonTextBn, setNoticeButtonTextBn] = useState(siteConfig.openingNotice?.buttonText_bn || '');
  const [noticeImage, setNoticeImage] = useState(siteConfig.openingNotice?.image || '');
  const [noticeUploading, setNoticeUploading] = useState(false);
  const noticeFileRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSiteName(siteConfig.siteName || 'Alpha Tech');
    setAddress(siteConfig.address || '');
    setPhone(siteConfig.topBar?.phone || siteConfig.footer?.phone || '');
    setEmail(siteConfig.footer?.email || '');
    setFreeShippingLimit(String((siteConfig as any).free_delivery_min_amount ?? 0));
    setNoticeEnabled(Boolean(siteConfig.openingNotice?.enabled));
    setNoticeTitle(siteConfig.openingNotice?.title || '');
    setNoticeTitleBn(siteConfig.openingNotice?.title_bn || '');
    setNoticeDesc(siteConfig.openingNotice?.description || '');
    setNoticeDescBn(siteConfig.openingNotice?.description_bn || '');
    setNoticeButtonText(siteConfig.openingNotice?.buttonText || '');
    setNoticeButtonTextBn(siteConfig.openingNotice?.buttonText_bn || '');
    setNoticeImage(siteConfig.openingNotice?.image || '');
  }, [siteConfig]);

  const handleNoticeImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image file size must be under 5 MB', 'error');
      if (noticeFileRef.current) noticeFileRef.current.value = '';
      return;
    }
    if (!/\.(jpe?g|png|webp)$/i.test(file.name)) {
      showToast('Only JPG, PNG, and WebP images are allowed', 'error');
      if (noticeFileRef.current) noticeFileRef.current.value = '';
      return;
    }

    setNoticeUploading(true);
    try {
      const uploaded = await uploadImageFile(file, 'banners');
      setNoticeImage(uploaded.url);
      showToast('Notice banner image uploaded successfully!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Image upload failed', 'error');
    } finally {
      setNoticeUploading(false);
      if (noticeFileRef.current) noticeFileRef.current.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const existing = sanitizeGlobalSiteConfigForSave(
        (await cmsApiService.getDoc<any>('siteConfig', 'global')) || {}
      );
      const fallbackClean = sanitizeGlobalSiteConfigForSave(siteConfig);
      const limitNum = Math.max(0, Number(freeShippingLimit) || 0);
      const next = sanitizeGlobalSiteConfigForSave({
        ...existing,
        siteName: siteName.trim(),
        address: address.trim(),
        free_delivery_min_amount: limitNum,
        topBar: {
          ...(existing.topBar || fallbackClean.topBar),
          phone: phone.trim(),
          freeShippingLimit: limitNum,
        },
        footer: {
          ...(existing.footer || fallbackClean.footer),
          phone: phone.trim(),
          email: email.trim(),
        },
        openingNotice: {
          ...(existing.openingNotice || fallbackClean.openingNotice || {}),
          enabled: noticeEnabled,
          title: noticeTitle.trim() || undefined,
          title_bn: noticeTitleBn.trim() || undefined,
          description: noticeDesc.trim() || undefined,
          description_bn: noticeDescBn.trim() || undefined,
          buttonText: noticeButtonText.trim() || undefined,
          buttonText_bn: noticeButtonTextBn.trim() || undefined,
          image: noticeImage.trim() || undefined,
        },
      });
      await cmsApiService.upsertDoc('siteConfig', 'global', next);
      window.dispatchEvent(new CustomEvent('site-config-updated', { detail: next }));
      showToast('Store configuration saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl font-sans">
      <div className="admin-panel-card">
        <h3 className="font-display text-2xl font-extrabold text-[#0F172A] flex items-center gap-2.5">
          <SettingsIcon className="text-[#2563EB]" size={24} />
          Store Configuration & Opening Notice
        </h3>
        <p className="text-xs font-semibold text-slate-500 mt-1">
          Manage store details, free-shipping threshold & popup announcement
        </p>
      </div>

      <form onSubmit={handleSave} className="admin-panel-card space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FormInput label="Store Name" value={siteName} onChange={(e) => setSiteName(e.target.value)} />
          <FormInput
            label="Free Shipping Min Threshold (৳, 0 = Area Fee Only)"
            type="number"
            min={0}
            value={freeShippingLimit}
            onChange={(e) => setFreeShippingLimit(e.target.value)}
          />
          <FormInput label="Support Phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <FormInput label="Support Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <FormInput label="Store Address" value={address} onChange={(e) => setAddress(e.target.value)} />

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <FormCheckbox
            checked={noticeEnabled}
            onChange={(e) => setNoticeEnabled(e.target.checked)}
            label="Enable Storefront Opening Notice Popup"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormInput label="Announcement Title (EN)" value={noticeTitle} onChange={(e) => setNoticeTitle(e.target.value)} />
            <FormInput label="Announcement Title (BN)" value={noticeTitleBn} onChange={(e) => setNoticeTitleBn(e.target.value)} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormTextarea
              label="Announcement Message (EN)"
              rows={3}
              value={noticeDesc}
              onChange={(e) => setNoticeDesc(e.target.value)}
            />
            <FormTextarea
              label="Announcement Message (BN)"
              rows={3}
              value={noticeDescBn}
              onChange={(e) => setNoticeDescBn(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormInput
              label="Button Label (EN)"
              value={noticeButtonText}
              onChange={(e) => setNoticeButtonText(e.target.value)}
              placeholder="e.g. Shop Now"
            />
            <FormInput
              label="Button Label (BN)"
              value={noticeButtonTextBn}
              onChange={(e) => setNoticeButtonTextBn(e.target.value)}
              placeholder="e.g. এখনই কিনুন"
            />
          </div>

          <UploadField
            label="Notice Banner Image"
            value={noticeImage}
            onChange={setNoticeImage}
            uploading={noticeUploading}
            inputRef={noticeFileRef}
            onFileChange={handleNoticeImageUpload}
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="md"
          loading={saving}
          loadingText="Saving..."
          leftIcon={<Save size={16} />}
        >
          Save Configuration
        </Button>
      </form>
    </div>
  );
}

function UploadField({ label, value, onChange, uploading, inputRef, onFileChange }: any) {
  return (
    <div className="space-y-2">
      <label className="input-label">{label}</label>
      <div className="flex flex-col sm:flex-row gap-2">
        <FormInput
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://..."
          containerClassName="flex-1"
        />
        <Button
          type="button"
          variant="primary"
          size="md"
          loading={uploading}
          loadingText="Uploading..."
          leftIcon={<Upload size={14} />}
          onClick={() => inputRef.current?.click()}
        >
          Upload
        </Button>
        <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={onFileChange} />
      </div>
      {value && !value.startsWith('data:') && (
        <div className="p-2 bg-slate-50 rounded-xl inline-block border border-slate-200/80">
          <img src={value} alt={label} className="h-12 object-contain" referrerPolicy="no-referrer" />
        </div>
      )}
    </div>
  );
}
