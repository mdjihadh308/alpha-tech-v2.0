import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import {
  User,
  Phone,
  MapPin,
  Edit2,
  X,
  Package,
  ChevronRight,
  LogOut,
  Key,
  Camera,
  CheckCircle2,
  Clock,
  Truck,
  ShieldAlert,
  Lock,
  Download,
  Printer,
  Receipt,
  Upload,
  Trash2,
} from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import { useLanguage } from '@/context/LanguageContext';
import { useLogo } from '@/context/LogoContext';
import { ProfessionalInvoice } from '@/components/common/ProfessionalInvoice';
import ProfilePhotoUploadModal from '@/components/profile/ProfilePhotoUploadModal';
import { formatCurrency } from '@/utils/currency';
import { apiFetch } from '@/lib/apiClient';
import { mapOrder } from '@/lib/mappers';
import { Button, IconButton, Badge, FormInput, FormSelect, Modal, EmptyState } from '@/components/ui';

function safeFormatDate(value: any, locale: string): string {
  if (!value) return 'N/A';
  try {
    const d = new Date(value);
    if (isNaN(d.getTime())) return 'N/A';
    return d.toLocaleDateString(locale);
  } catch {
    return 'N/A';
  }
}

export default function ProfilePage({ isAdmin, onAdminClick }: { isAdmin?: boolean; onAdminClick?: () => void }) {
  const { user, logout, updateProfile, uploadAvatar, removeAvatar } = useAuth();
  const { language, t } = useLanguage();
  const { logoSettings, desktopLogoUrl, brandName } = useLogo();
  const [profile, setProfile] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'orders'>('profile');
  const [isEditing, setIsEditing] = useState(false);
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [removingPhoto, setRemovingPhoto] = useState(false);
  const [formData, setFormData] = useState<any>({});
  const { showToast } = useToast();
  const [orders, setOrders] = useState<any[]>([]);
  const [isUpdating, setIsUpdating] = useState(false);
  const invoiceRef = useRef<any>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [deliveryAreas, setDeliveryAreas] = useState<any[]>([]);

  useEffect(() => {
    if (!user?.id) return;
    const baseProfile = {
      name: user.name || 'User',
      email: user.email || '',
      phone: user.phone || '',
      address: '',
      city: '',
      postal_code: '',
      delivery_area_id: '',
      createdAt: user.createdAt || new Date(),
      provider: 'local',
      lastLogin: user.lastLoginAt || new Date(),
      photoURL: user.avatarUrl || '',
    };
    setProfile(baseProfile);
    setFormData(baseProfile);

    Promise.all([
      apiFetch('/api/orders?page=1&limit=20').catch((err) => {
        console.error('[ProfilePage] Failed to load orders:', err);
        return null;
      }),
      apiFetch('/api/addresses').catch((err) => {
        console.error('[ProfilePage] Failed to load addresses:', err);
        return null;
      }),
      apiFetch('/api/delivery-areas').catch((err) => {
        console.error('[ProfilePage] Failed to load delivery areas:', err);
        return null;
      }),
    ]).then(([ordersRes, addressesRes, areasRes]) => {
      if (ordersRes?.success && Array.isArray(ordersRes.data)) {
        setOrders(ordersRes.data.map(mapOrder));
      } else {
        setOrders([]);
      }

      if (areasRes?.success && Array.isArray(areasRes.data)) {
        setDeliveryAreas(areasRes.data.filter((d: any) => d.active !== false));
      }

      if (addressesRes?.success && Array.isArray(addressesRes.data) && addressesRes.data.length > 0) {
        const defaultAddr = addressesRes.data.find((a: any) => a.is_default) || addressesRes.data[0];
        const street = defaultAddr?.street_address || '';
        const cityVal = defaultAddr?.city || '';
        const postalVal = defaultAddr?.postal_code || '';
        const areaIdVal = defaultAddr?.delivery_area_id || '';
        setProfile((prev: any) => (prev ? { ...prev, address: street, city: cityVal, postal_code: postalVal, delivery_area_id: areaIdVal } : prev));
        setFormData((prev: any) => ({ ...prev, address: street, city: cityVal, postal_code: postalVal, delivery_area_id: areaIdVal }));
      }
    });
  }, [user?.id]);

  useEffect(() => {
    setProfile((prev: any) => (prev ? { ...prev, photoURL: user?.avatarUrl || '' } : prev));
    setAvatarFailed(false);
  }, [user?.avatarUrl]);

  useEffect(() => {
    if (!selectedOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder]);

  if (!user) {
    return (
      <div className={`min-h-[60vh] flex items-center justify-center p-4 ${language === 'bn' ? 'font-bn' : ''}`}>
        <EmptyState
          icon={<User size={28} className="text-[#2563EB]" />}
          title={t('access_restricted')}
          description={t('login_required_profile')}
        />
      </div>
    );
  }

  const handleUpdate = async () => {
    if (!user) return;
    setIsUpdating(true);
    try {
      const updatedUser = await updateProfile({
        name: String(formData.name || '').trim(),
        phone: formData.phone ? String(formData.phone).trim() : null,
      });

      const trimmedAddress = String(formData.address || '').trim();
      const trimmedCity = String(formData.city || '').trim();
      const trimmedPostal = String(formData.postal_code || '').trim();
      const areaId = String(formData.delivery_area_id || '').trim();

      if (trimmedAddress || trimmedCity || trimmedPostal || areaId) {
        if (!trimmedAddress || !trimmedCity || !trimmedPostal || !areaId) {
          throw new Error(
            language === 'en'
              ? 'Please complete street address, city, postal code, and delivery area.'
              : 'অনুগ্রহ করে রাস্তার ঠিকানা, শহর, পোস্টাল কোড এবং ডেলিভারি এলাকা সম্পূর্ণ করুন।'
          );
        }
        const addressRes = await apiFetch('/api/addresses', {
          method: 'POST',
          body: JSON.stringify({
            label: 'Home',
            recipient_name: updatedUser.name,
            phone: updatedUser.phone || formData.phone || '',
            street_address: trimmedAddress,
            city: trimmedCity,
            postal_code: trimmedPostal,
            delivery_area_id: areaId,
            is_default: true,
          }),
        });
        if (!addressRes?.success) {
          throw new Error(addressRes?.error?.message || 'Failed to save address');
        }
      }

      setProfile((prev: any) => ({
        ...prev,
        name: updatedUser.name,
        phone: updatedUser.phone || '',
        address: trimmedAddress || prev?.address || '',
        city: trimmedCity || prev?.city || '',
        postal_code: trimmedPostal || prev?.postal_code || '',
        delivery_area_id: areaId || prev?.delivery_area_id || '',
        photoURL: updatedUser.avatarUrl || prev?.photoURL || '',
      }));
      showToast(language === 'en' ? 'Profile updated successfully' : 'প্রোফাইল সফলভাবে আপডেট করা হয়েছে', 'success');
      setIsEditing(false);
    } catch (err: any) {
      console.error('[ProfilePage] Update failed:', err);
      showToast(err?.message || (language === 'en' ? 'Failed to update profile' : 'প্রোফাইল আপডেট করতে ব্যর্থ হয়েছে'), 'error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleUploadProfilePhoto = async (file: File, onProgress: (percent: number) => void) => {
    const updatedUser = await uploadAvatar(file, onProgress);
    setProfile((prev: any) => (prev ? { ...prev, photoURL: updatedUser.avatarUrl || '' } : prev));
    setAvatarFailed(false);
    showToast(
      language === 'en' ? 'Profile photo updated successfully!' : 'প্রোফাইল ছবি সফলভাবে আপডেট হয়েছে!',
      'success'
    );
  };

  const handleRemoveProfilePhoto = async () => {
    setRemovingPhoto(true);
    try {
      const updatedUser = await removeAvatar();
      setProfile((prev: any) => (prev ? { ...prev, photoURL: updatedUser.avatarUrl || '' } : prev));
      setAvatarFailed(false);
      showToast(
        language === 'en' ? 'Profile photo removed.' : 'প্রোফাইল ছবি মুছে ফেলা হয়েছে।',
        'success'
      );
    } catch (err: any) {
      showToast(
        err?.message || (language === 'en' ? 'Failed to remove photo' : 'ছবি মুছতে ব্যর্থ হয়েছে'),
        'error'
      );
      throw err;
    } finally {
      setRemovingPhoto(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast(language === 'en' ? 'New password must be at least 8 characters.' : 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast(language === 'en' ? 'New passwords do not match.' : 'নতুন পাসওয়ার্ড দুটি মেলেনি।', 'error');
      return;
    }
    setChangingPassword(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      showToast(language === 'en' ? 'Password updated successfully!' : 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে!', 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setShowPasswordModal(false);
    } catch (err: any) {
      showToast(err?.message || (language === 'en' ? 'Failed to change password' : 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে'), 'error');
    } finally {
      setChangingPassword(false);
    }
  };

  return (
    <div className={`max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6 sm:space-y-8 ${language === 'bn' ? 'font-bn' : ''}`}>
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          <div className="relative group shrink-0">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl sm:rounded-3xl bg-slate-100 flex items-center justify-center overflow-hidden border-2 border-white shadow-md ring-1 ring-slate-200/80">
              {profile?.photoURL && !avatarFailed ? (
                <img
                  src={profile.photoURL}
                  alt={profile.name}
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <User size={34} className="text-slate-400" />
              )}
            </div>
            <IconButton
              variant="primary"
              size="sm"
              aria-label={profile?.photoURL ? 'Change profile photo' : 'Upload profile photo'}
              onClick={() => setShowPhotoModal(true)}
              className="absolute -bottom-1 -right-1 border-2 border-white shadow-md transition-transform hover:scale-105"
            >
              <Camera size={15} />
            </IconButton>
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F172A] leading-tight truncate">
              {profile?.name || 'User'}
            </h1>
            <p className="text-slate-500 font-semibold text-xs sm:text-sm mt-1 truncate">
              {profile?.phone || profile?.email || 'No phone number'}
            </p>
            <div className="flex flex-wrap items-center gap-2 mt-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowPhotoModal(true)}
                leftIcon={<Upload size={13} />}
                className="h-7 px-2.5 text-[11px]"
              >
                {profile?.photoURL
                  ? (language === 'en' ? 'Change Photo' : 'ছবি পরিবর্তন')
                  : (language === 'en' ? 'Upload Photo' : 'ছবি আপলোড')}
              </Button>
              {profile?.photoURL && !avatarFailed && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  loading={removingPhoto}
                  onClick={() => void handleRemoveProfilePhoto()}
                  leftIcon={<Trash2 size={13} />}
                  className="h-7 px-2.5 text-[11px] text-red-600 hover:bg-red-50 hover:text-red-700"
                >
                  {language === 'en' ? 'Remove Photo' : 'ছবি মুছুন'}
                </Button>
              )}
              {profile?.lastLogin && (
                <Badge variant="primary">
                  {t('last_active')} {safeFormatDate(profile.lastLogin, language === 'bn' ? 'bn-BD' : 'en-US')}
                </Badge>
              )}
              {isAdmin && (
                <Button
                  variant="success"
                  size="sm"
                  onClick={onAdminClick}
                  leftIcon={<Lock size={12} />}
                  className="h-7 px-2.5 text-[11px]"
                >
                  {user?.roles?.some((r) => r === 'admin' || r === 'super_admin')
                    ? (language === 'en' ? 'Admin Dashboard' : 'এডমিন ড্যাশবোর্ড')
                    : (language === 'en' ? 'Staff Dashboard' : 'স্টাফ ড্যাশবোর্ড')}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Profile / Orders Tab Switcher */}
        <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200/80 shadow-2xs self-start md:self-auto">
          <Button
            variant={activeTab === 'profile' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('profile')}
          >
            {t('profile')}
          </Button>
          <Button
            variant={activeTab === 'orders' ? 'primary' : 'ghost'}
            size="sm"
            onClick={() => setActiveTab('orders')}
          >
            {t('order_history')} (<span className="tabular-nums">{orders.length}</span>)
          </Button>
        </div>
      </div>

      {/* Device-Only Profile Photo Upload Modal */}
      <ProfilePhotoUploadModal
        open={showPhotoModal}
        onClose={() => setShowPhotoModal(false)}
        currentAvatarUrl={profile?.photoURL}
        userName={profile?.name || 'User'}
        language={language}
        onUploadFile={handleUploadProfilePhoto}
        onRemovePhoto={handleRemoveProfilePhoto}
      />

      {/* Change Password Modal */}
      <Modal
        open={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        title={language === 'en' ? 'Change Password' : 'পাসওয়ার্ড পরিবর্তন করুন'}
        size="md"
      >
        <form onSubmit={handleChangePassword} className="space-y-4">
          <FormInput
            label={language === 'en' ? 'Current password' : 'বর্তমান পাসওয়ার্ড'}
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <FormInput
            label={language === 'en' ? 'New password (min 8 chars)' : 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)'}
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <FormInput
            label={language === 'en' ? 'Confirm new password' : 'নতুন পাসওয়ার্ড নিশ্চিত করুন'}
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setShowPasswordModal(false)}>
              {t('cancel')}
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={changingPassword}>
              {t('save_changes')}
            </Button>
          </div>
        </form>
      </Modal>

      <AnimatePresence mode="wait">
        {activeTab === 'profile' ? (
          <motion.div
            key="profile"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="card-surface p-5 sm:p-8"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-5 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A]">{t('minimal_profile')}</h2>
                <p className="text-slate-500 text-xs sm:text-sm font-medium mt-0.5">{t('essential_details')}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button
                  variant={isEditing ? 'danger' : 'outline'}
                  size="md"
                  leftIcon={isEditing ? <X size={16} /> : <Edit2 size={16} />}
                  onClick={() => {
                    if (isEditing && profile) {
                      setFormData(profile);
                    }
                    setIsEditing(!isEditing);
                  }}
                >
                  {isEditing ? t('cancel') : t('edit_profile')}
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  leftIcon={<LogOut size={16} />}
                  onClick={logout}
                >
                  {t('logout')}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <FormInput
                id="profile-name-input"
                label={t('full_name')}
                leftAdornment={<User size={16} />}
                value={formData.name || ''}
                disabled={!isEditing}
                onChange={(e) => setFormData((prev: any) => ({ ...prev, name: e.target.value }))}
              />
              <FormInput
                id="profile-phone-input"
                label={t('phone_number')}
                leftAdornment={<Phone size={16} />}
                value={formData.phone || ''}
                disabled={!isEditing}
                placeholder="01XXXXXXXXX"
                onChange={(e) => setFormData((prev: any) => ({ ...prev, phone: e.target.value }))}
              />
              <FormInput
                id="profile-address-input"
                label={t('street_address')}
                leftAdornment={<MapPin size={16} />}
                value={formData.address || ''}
                disabled={!isEditing}
                onChange={(e) => setFormData((prev: any) => ({ ...prev, address: e.target.value }))}
              />
              <FormInput
                id="profile-city-input"
                label={t('city')}
                leftAdornment={<MapPin size={16} />}
                value={formData.city || ''}
                disabled={!isEditing}
                placeholder="Dhaka"
                onChange={(e) => setFormData((prev: any) => ({ ...prev, city: e.target.value }))}
              />
              <FormInput
                id="profile-postal-input"
                label={t('postal_code')}
                leftAdornment={<MapPin size={16} />}
                value={formData.postal_code || ''}
                disabled={!isEditing}
                placeholder="1212"
                onChange={(e) => setFormData((prev: any) => ({ ...prev, postal_code: e.target.value }))}
              />
              <FormSelect
                id="profile-delivery-area"
                label={t('delivery_area')}
                disabled={!isEditing}
                value={formData.delivery_area_id || ''}
                onChange={(e) => setFormData((prev: any) => ({ ...prev, delivery_area_id: e.target.value }))}
              >
                <option value="">{t('select_area')}</option>
                {deliveryAreas.map((area) => (
                  <option key={area.id} value={area.id}>
                    {language === 'en' ? area.name : (area.name_bn || area.name)} (৳{area.shipping_charge})
                  </option>
                ))}
              </FormSelect>

              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <span className="input-label">{t('account_info')}</span>
                <div className="bg-slate-50 border border-slate-200/70 rounded-xl px-4 py-3 text-xs font-semibold text-slate-500 flex flex-col sm:flex-row gap-2 justify-between">
                  <span>{t('created')} {safeFormatDate(profile?.createdAt, language === 'bn' ? 'bn-BD' : 'en-US')}</span>
                  <span>{t('source')} {profile?.provider || 'password'}</span>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-6 border-t border-slate-100">
              {isEditing ? (
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  loading={isUpdating}
                  loadingText={language === 'en' ? 'Saving...' : 'সেভ হচ্ছে...'}
                  onClick={handleUpdate}
                >
                  {t('save_changes')}
                </Button>
              ) : (
                <div className="flex flex-col md:flex-row items-stretch md:items-center gap-4">
                  <div className="bg-amber-50 border border-amber-200/80 p-4 rounded-2xl flex-1">
                    <div className="flex items-center gap-2 text-amber-800 mb-1">
                      <ShieldAlert size={17} />
                      <span className="font-bold text-xs uppercase tracking-wider">{t('account_safety_policy')}</span>
                    </div>
                    <p className="text-amber-700 font-medium text-xs leading-relaxed">
                      {t('safety_policy_desc')}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={() => setShowPasswordModal(true)}
                    leftIcon={<Key size={17} />}
                    className="w-full md:w-auto"
                  >
                    {t('change_password')}
                  </Button>
                </div>
              )}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="orders"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="card-surface p-5 sm:p-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-5 border-b border-slate-100">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A]">{t('order_history')}</h2>
                <p className="text-slate-500 text-xs sm:text-sm font-medium mt-0.5">{t('track_purchases')}</p>
              </div>
              <Badge variant="primary" pill>
                {orders.length} {t('total_orders')}
              </Badge>
            </div>

            {orders.length === 0 ? (
              <EmptyState
                icon={<Package size={28} />}
                title={t('no_orders_yet')}
                description={t('no_orders_desc')}
                className="border-dashed"
              />
            ) : (
              <div className="space-y-3">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedOrder(order)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedOrder(order);
                      }
                    }}
                    className="group bg-slate-50/70 hover:bg-white hover:shadow-md transition-all p-4 sm:p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-slate-200/70 hover:border-[#2563EB]/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <div className="w-12 h-12 bg-white border border-slate-200/80 rounded-xl flex items-center justify-center text-slate-400 group-hover:text-[#2563EB] shrink-0">
                        {getStatusIcon(order.status || '')}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-mono font-extrabold text-[#0F172A] text-sm sm:text-base tabular-nums">
                            #{(order.orderNumber ? order.orderNumber : (order.id || '').slice(-8)).toUpperCase()}
                          </p>
                          <Badge variant={getStatusVariant(order.status || '')} pill>
                            {order.status}
                          </Badge>
                        </div>
                        <p className="text-slate-500 font-medium text-xs mt-1 tabular-nums">
                          {t('placed_on')} {safeFormatDate(order.createdAt, language === 'bn' ? 'bn-BD' : 'en-US')} •{' '}
                          {order.items?.length || 0} {t('items')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-4 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-200/70">
                      <div className="sm:text-right">
                        <p className="text-slate-400 font-bold text-[10px] uppercase tracking-wider">{t('total_amount')}</p>
                        <p className="font-extrabold text-lg sm:text-xl text-[#2563EB] tabular-nums">
                          {formatCurrency(order.total || 0)}
                        </p>
                      </div>
                      <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 group-hover:bg-[#2563EB] group-hover:text-white group-hover:border-[#2563EB] transition-colors">
                        <ChevronRight size={18} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Order Invoice Modal */}
      <AnimatePresence>
        {selectedOrder && (
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedOrder(null)}
            className="fixed inset-0 z-[600] flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-y-auto bg-slate-900/60 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white w-full max-w-4xl rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl flex flex-col overflow-hidden max-h-[94vh] my-auto"
            >
              <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 bg-[#2563EB] rounded-xl flex items-center justify-center text-white shrink-0">
                    <Receipt size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-lg font-bold text-[#0F172A] truncate">
                      {language === 'en' ? 'Digital Invoice' : 'ডিজিটাল ইনভয়েস'}
                    </h3>
                    <p className="text-[11px] font-mono font-bold uppercase text-slate-400 tracking-wider tabular-nums truncate">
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
                    <span className="hidden sm:inline">{language === 'en' ? 'Download PDF' : 'পিডিএফ'}</span>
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
                    aria-label="Close order invoice"
                    onClick={() => setSelectedOrder(null)}
                  >
                    <X size={20} />
                  </IconButton>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-50/50 custom-scrollbar">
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
    </div>
  );
}

function getStatusIcon(status: string) {
  switch (status.toLowerCase()) {
    case 'pending':
      return <Clock size={20} />;
    case 'shipped':
      return <Truck size={20} />;
    case 'delivered':
      return <CheckCircle2 size={20} />;
    case 'cancelled':
      return <ShieldAlert size={20} />;
    default:
      return <Package size={20} />;
  }
}

function getStatusVariant(status: string) {
  switch (status.toLowerCase()) {
    case 'pending':
      return 'warning' as const;
    case 'confirmed':
    case 'processing':
    case 'shipped':
      return 'primary' as const;
    case 'delivered':
      return 'success' as const;
    case 'cancelled':
      return 'danger' as const;
    default:
      return 'neutral' as const;
  }
}
