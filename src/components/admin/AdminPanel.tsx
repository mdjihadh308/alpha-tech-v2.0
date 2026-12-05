import { useState, useEffect, useRef, createContext, useContext, lazy, Suspense } from 'react';
import { cmsApiService } from '@/services/cmsApiService';
import {
  X,
  LayoutGrid,
  ShoppingBag,
  Receipt,
  User,
  Package,
  Truck,
  Menu,
  Settings as SettingsIcon,
  BarChart3,
  Ticket,
  CreditCard,
  Palette,
  MessageCircle,
  AlertTriangle,
  Star,
  Download,
  Printer,
  FileText,
  Database,
  Award,
  ArrowLeft,
  ShieldCheck,
} from 'lucide-react';
import { ProfessionalInvoice } from '@/components/common/ProfessionalInvoice';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { useLanguage } from '@/context/LanguageContext';
import { useLogo, BrandLogoMark } from '@/context/LogoContext';
import { useAuth } from '@/context/AuthContext';
import { apiFetch } from '@/lib/apiClient';
import {
  mapDashboardStats,
  mapOrder,
  mapProduct,
} from '@/lib/mappers';
import { Button, IconButton, Badge, Modal, EmptyState } from '@/components/ui';
import {
  BrandManager,
  NavigationManager,
  HomepageSectionsManager,
  PagesManager,
  MigrationBackupManager
} from './CmsManagers';
import {
  ProductManager,
  CategoryManager,
  MeasurementUnitManager,
  CouponManager,
} from './AdminCatalogManagers';
import {
  BannerManager,
  OrderManager,
  CustomerManager,
  DeliveryOperationsManager,
} from './AdminOperationsManagers';
import {
  LogoSettingsManager,
  WhatsAppSettingsManager,
  PaymentGatewayManager,
  ConfigManager,
} from './AdminSettingsManagers';
import { PaymentManagement } from './PaymentManagement';
import { StaffManagement } from './StaffManagement';
import {
  isStaffRole,
  isAdminOrAbove,
  isSuperAdmin,
  getPrimaryRole,
  getRoleLabel,
  canAccessAdminTab,
} from '@/lib/rbac';

const AnalyticsManager = lazy(() => import('./AnalyticsManager').then(m => ({ default: m.AnalyticsManager })));

export {
  AnalyticsManager,
  ProductManager,
  CategoryManager,
  MeasurementUnitManager,
  CouponManager,
  BannerManager,
  OrderManager,
  CustomerManager,
  DeliveryOperationsManager,
  PaymentGatewayManager,
  ConfigManager,
  LogoSettingsManager,
  WhatsAppSettingsManager,
};

interface ConfirmOptions {
  title: string;
  message: string;
  onConfirm: () => Promise<void> | void;
}

const AdminConfirmContext = createContext<(opts: ConfirmOptions) => void>(() => {});
export const useAdminConfirm = () => useContext(AdminConfirmContext);

export default function AdminPanel({ onClose, isAdmin: initialIsAdmin }: { onClose: () => void, isAdmin: boolean }) {
  const [activeTab, setActiveTab] = useState('dashboard');
  const { backendUser } = useAuth();
  const hasStaffAccess = Boolean(initialIsAdmin || isStaffRole(backendUser?.roles));
  const adminOrAbove = isAdminOrAbove(backendUser?.roles);
  const superAdmin = isSuperAdmin(backendUser?.roles);
  const primaryRole = getPrimaryRole(backendUser?.roles);

  const [stats, setStats] = useState({ sales: 0, orders: 0, products: 0, customers: 0 });
  const [dashboardData, setDashboardData] = useState<any[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<any[]>([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const [customerOrders, setCustomerOrders] = useState<any[]>([]);

  const { language, t } = useLanguage();
  const { brandFirstWord, brandRestWords } = useLogo();

  const viewCustomer = async (cust: any) => {
    let targetUserId = '';
    if (typeof cust === 'string') {
      targetUserId = cust;
    } else if (cust && cust.userId) {
      targetUserId = cust.userId;
    } else if (cust && cust.id && !cust.items) {
      targetUserId = cust.id;
    }

    if (targetUserId) {
      try {
        const docData = await cmsApiService.getDoc('users', targetUserId);
        if (docData) {
          const fullCust = { id: targetUserId, ...(docData as object) };
          setSelectedCustomer(fullCust);
          const allOrders = (await cmsApiService.getCollection('orders')).map(mapOrder);
          setCustomerOrders(allOrders.filter((o: any) => o.userId === targetUserId));
        } else {
          setSelectedCustomer(cust?.customer ? { ...cust.customer, id: targetUserId } : cust);
          const allOrders = (await cmsApiService.getCollection('orders')).map(mapOrder);
          setCustomerOrders(allOrders.filter((o: any) => o.userId === targetUserId));
        }
      } catch (err) {
        console.error("Error in viewCustomer:", err);
      }
    } else if (cust?.customer) {
      setSelectedCustomer({
        name: `${cust.customer.firstName || ''} ${cust.customer.lastName || ''}`.trim() || cust.customer.name || 'Guest Customer',
        email: cust.customer.email || 'N/A',
        phone: cust.customer.phone || 'N/A',
        address: cust.customer.address || 'N/A',
        id: cust.id || 'guest',
      });
      setCustomerOrders([cust]);
    }
  };

  const viewOrder = async (order: any) => {
    setSelectedOrder(order);
  };

  useEffect(() => {
    if (!canAccessAdminTab(backendUser?.roles, activeTab)) {
      setActiveTab('dashboard');
    }
  }, [backendUser?.roles, activeTab]);

  useEffect(() => {
    if (!hasStaffAccess) return;
    let isMounted = true;

    apiFetch('/api/dashboard/stats')
      .then((res) => {
        if (!isMounted || !res?.success || !res.data) return;
        const mapped = mapDashboardStats(res.data);
        setStats({
          sales: mapped.sales,
          orders: mapped.orders,
          products: mapped.products,
          customers: mapped.customers,
        });
        setLowStockProducts(mapped.lowStockProducts);
        if (mapped.salesTrend.length > 0) {
          setDashboardData(mapped.salesTrend);
        }
      })
      .catch((err) => {
        console.error('[AdminPanel] Failed to load dashboard stats:', err);
      });

    const unsubOrders = cmsApiService.subscribeCollection('orders', (rawOrders: any[]) => {
      const orders = rawOrders.map(mapOrder);
      const deliveredOrders = orders.filter((doc: any) => doc.status === 'Delivered');
      const sales = deliveredOrders.reduce((acc, doc: any) => acc + (Number(doc.total) || 0), 0);
      setStats(prev => ({
        ...prev,
        orders: prev.orders || orders.length,
        sales: adminOrAbove ? (prev.sales || sales) : 0,
      }));

      if (adminOrAbove) {
        const last7Days = [...Array(7)].map((_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - (6 - i));
          return d.toISOString().split('T')[0];
        });

        const trendData = last7Days.map(dateStr => {
          const dayTotal = orders
            .filter((o: any) => {
              const oDate = o.createdAt ? new Date(o.createdAt) : null;
              return oDate && !isNaN(oDate.getTime()) ? oDate.toISOString().split('T')[0] === dateStr : false;
            })
            .reduce((acc, o: any) => acc + (Number(o.total) || 0), 0);

          const dayName = new Date(dateStr).toLocaleDateString(language === 'en' ? 'en-US' : 'bn-BD', { weekday: 'short' });
          return { name: dayName, sales: dayTotal };
        });
        setDashboardData(prev => (prev.length > 0 ? prev : trendData));
      }
    });

    const unsubProducts = cmsApiService.subscribeCollection('products', (rawProds: any[]) => {
      const allProds = rawProds.map(mapProduct);
      setStats(prev => ({ ...prev, products: prev.products || allProds.length }));
      const low = allProds
        .filter((p: any) => {
          const avail = Number(p.available_qty ?? p.stock ?? 0);
          const threshold = Number(p.low_stock_threshold ?? 5);
          return p.enabled !== false && avail <= threshold;
        })
        .sort((a: any, b: any) => Number(a.available_qty ?? a.stock ?? 0) - Number(b.available_qty ?? b.stock ?? 0))
        .slice(0, 4);
      setLowStockProducts(prev => (prev.length > 0 ? prev : low));
    });

    const unsubCustomers = adminOrAbove
      ? cmsApiService.subscribeCollection('users', (users: any[]) => {
          setStats(prev => ({ ...prev, customers: prev.customers || users.length }));
        })
      : () => {};

    return () => {
      isMounted = false;
      unsubOrders();
      unsubProducts();
      unsubCustomers();
    };
  }, [hasStaffAccess, adminOrAbove, language]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  if (!hasStaffAccess) {
    return (
      <div className="fixed inset-0 bg-[#0F172A]/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4 font-sans">
        <div className="bg-white rounded-2xl sm:rounded-3xl p-6 sm:p-8 max-w-md w-full text-center shadow-2xl border border-slate-200/80">
          <div className="w-14 h-14 rounded-2xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center mx-auto mb-4">
            <User className="w-7 h-7" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] mb-2">
            {language === 'en' ? 'Staff Access Required' : 'স্টাফ অ্যাক্সেস প্রয়োজন'}
          </h2>
          <p className="text-sm text-slate-500 mb-6 leading-relaxed">
            {language === 'en'
              ? 'Please sign in with an authorized Super Admin, Admin, or Manager account to access the management dashboard.'
              : 'ম্যানেজমেন্ট ড্যাশবোর্ড অ্যাক্সেস করতে অনুগ্রহ করে অনুমোদিত স্টাফ অ্যাকাউন্ট দিয়ে সাইন ইন করুন।'}
          </p>
          <Button variant="primary" size="md" fullWidth onClick={onClose}>
            {language === 'en' ? 'Close & Return' : 'বন্ধ করুন'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <AdminConfirmContext.Provider value={(opts) => setConfirmState(opts)}>
      <div className="fixed inset-0 bg-slate-50 z-[100] flex flex-col font-sans">
        {/* Top Navigation */}
        <header className="h-16 md:h-18 bg-white px-4 sm:px-6 md:px-8 flex items-center justify-between shrink-0 border-b border-slate-200/80 relative z-20">
          <div className="flex items-center gap-3">
            <IconButton
              variant="outline"
              size="md"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden"
            >
              {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
            </IconButton>

            <div className="flex items-center gap-2.5">
              <BrandLogoMark
                variant="responsive"
                containerClassName="h-9 min-w-9 max-w-[110px] rounded-lg bg-white border border-slate-200/80 p-0.5 flex items-center justify-center shadow-2xs shrink-0 overflow-hidden"
                fallbackClassName="w-8 h-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0 shadow-xs"
                fallbackIcon="devices"
                fallbackIconSize={18}
              />
              <div className="flex flex-col leading-none">
                <span className="font-display text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
                  {brandFirstWord}
                </span>
                {brandRestWords && (
                  <span className="text-[11px] font-extrabold text-[#2563EB] tracking-wider uppercase -mt-0.5">
                    {brandRestWords}
                  </span>
                )}
              </div>
              <Badge variant={superAdmin ? 'warning' : adminOrAbove ? 'primary' : 'info'} className="hidden sm:inline-flex ml-1">
                {getRoleLabel(primaryRole, language as 'en' | 'bn')}
              </Badge>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              leftIcon={<ArrowLeft size={14} />}
              onClick={onClose}
              className="hidden sm:inline-flex"
            >
              {language === 'en' ? 'Back to Store' : 'স্টোরে ফিরুন'}
            </Button>
            <IconButton
              variant="outline"
              size="sm"
              aria-label="Close admin panel"
              onClick={onClose}
              className="sm:hidden"
            >
              <X size={16} />
            </IconButton>
          </div>
        </header>

        <div className="flex-1 flex overflow-hidden relative">
          {/* Sidebar */}
          <aside
            className={`
              fixed md:relative inset-y-0 left-0 z-40 w-72 bg-white border-r border-slate-200/80 p-4 sm:p-5 flex flex-col gap-5 overflow-y-auto custom-scrollbar transition-transform duration-200
              ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
            `}
          >
            <div>
              <p className={`text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-3 ${language === 'bn' ? 'font-bn' : ''}`}>
                {t('core_overview')}
              </p>
              <div className="space-y-1">
                <TabButton active={activeTab === 'dashboard'} onClick={() => { setActiveTab('dashboard'); setMobileMenuOpen(false); }} label={t('dashboard')} icon={<LayoutGrid size={17} />} />
                {adminOrAbove && (
                  <TabButton active={activeTab === 'analytics'} onClick={() => { setActiveTab('analytics'); setMobileMenuOpen(false); }} label={t('analytics')} icon={<BarChart3 size={17} />} />
                )}
              </div>
            </div>

            <div>
              <p className={`text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-3 ${language === 'bn' ? 'font-bn' : ''}`}>
                {t('catalog')}
              </p>
              <div className="space-y-1">
                <TabButton active={activeTab === 'products'} onClick={() => { setActiveTab('products'); setMobileMenuOpen(false); }} label={t('products')} icon={<ShoppingBag size={17} />} />
                {adminOrAbove && (
                  <>
                    <TabButton active={activeTab === 'categories'} onClick={() => { setActiveTab('categories'); setMobileMenuOpen(false); }} label={t('categories')} icon={<LayoutGrid size={17} />} />
                    <TabButton active={activeTab === 'brands'} onClick={() => { setActiveTab('brands'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Brands' : 'ব্র্যান্ডসমূহ'} icon={<Award size={17} />} />
                    <TabButton active={activeTab === 'units'} onClick={() => { setActiveTab('units'); setMobileMenuOpen(false); }} label={t('measurement_units')} icon={<Package size={17} />} />
                    <TabButton active={activeTab === 'deals'} onClick={() => { setActiveTab('deals'); setMobileMenuOpen(false); }} label={t('offers_coupons')} icon={<Ticket size={17} />} />
                  </>
                )}
              </div>
            </div>

            {adminOrAbove && (
              <div>
                <p className={`text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-3 ${language === 'bn' ? 'font-bn' : ''}`}>
                  {language === 'en' ? 'Content & CMS' : 'কনটেন্ট ও সিএমএস'}
                </p>
                <div className="space-y-1">
                  <TabButton active={activeTab === 'slides'} onClick={() => { setActiveTab('slides'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Banner Management' : 'ব্যানার ম্যানেজমেন্ট'} icon={<Package size={17} />} />
                  <TabButton active={activeTab === 'navigation'} onClick={() => { setActiveTab('navigation'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Navigation & Menus' : 'নেভিগেশন ও মেনু'} icon={<LayoutGrid size={17} />} />
                  <TabButton active={activeTab === 'homepage'} onClick={() => { setActiveTab('homepage'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Homepage Sections' : 'হোমপেজ সেকশন'} icon={<Star size={17} />} />
                  <TabButton active={activeTab === 'pages'} onClick={() => { setActiveTab('pages'); setMobileMenuOpen(false); }} label={language === 'en' ? 'About & Contact Pages' : 'অ্যাবাউট ও কন্টাক্ট পেজ'} icon={<FileText size={17} />} />
                </div>
              </div>
            )}

            <div>
              <p className={`text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-3 ${language === 'bn' ? 'font-bn' : ''}`}>
                {t('orders_users')}
              </p>
              <div className="space-y-1">
                <TabButton active={activeTab === 'orders'} onClick={() => { setActiveTab('orders'); setMobileMenuOpen(false); }} label={t('orders')} icon={<Receipt size={17} />} />
                {adminOrAbove && (
                  <>
                    <TabButton active={activeTab === 'customers'} onClick={() => { setActiveTab('customers'); setMobileMenuOpen(false); }} label={t('customers')} icon={<User size={17} />} />
                    <TabButton active={activeTab === 'delivery'} onClick={() => { setActiveTab('delivery'); setMobileMenuOpen(false); }} label={t('delivery_management')} icon={<Truck size={17} />} />
                  </>
                )}
              </div>
            </div>

            {adminOrAbove && (
              <div className="mt-auto">
                <p className={`text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2 px-3 ${language === 'bn' ? 'font-bn' : ''}`}>
                  {language === 'en' ? 'Team & Settings' : 'টিম ও সেটিংস'}
                </p>
                <div className="space-y-1">
                  <TabButton active={activeTab === 'staff'} onClick={() => { setActiveTab('staff'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Staff Management' : 'স্টাফ ম্যানেজমেন্ট'} icon={<ShieldCheck size={17} />} />
                  <TabButton active={activeTab === 'payments'} onClick={() => { setActiveTab('payments'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Payment Management' : 'পেমেন্ট ম্যানেজমেন্ট'} icon={<CreditCard size={17} />} />
                  <TabButton active={activeTab === 'config'} onClick={() => { setActiveTab('config'); setMobileMenuOpen(false); }} label={t('store_settings')} icon={<SettingsIcon size={17} />} />
                  <TabButton active={activeTab === 'branding'} onClick={() => { setActiveTab('branding'); setMobileMenuOpen(false); }} label={t('branding')} icon={<Palette size={17} />} />
                  <TabButton active={activeTab === 'whatsapp'} onClick={() => { setActiveTab('whatsapp'); setMobileMenuOpen(false); }} label={t('whatsapp_tunnel')} icon={<MessageCircle size={17} />} />
                  {superAdmin && (
                    <TabButton active={activeTab === 'migration'} onClick={() => { setActiveTab('migration'); setMobileMenuOpen(false); }} label={language === 'en' ? 'Migration & Backup' : 'মাইগ্রেশন ও ব্যাকআপ'} icon={<Database size={17} />} />
                  )}
                </div>
              </div>
            )}
          </aside>

          {mobileMenuOpen && (
            <div
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-30 md:hidden"
            />
          )}

          {/* Content */}
          <main className="flex-1 bg-slate-50/60 overflow-y-auto p-4 sm:p-6 md:p-8 w-full min-w-0">
            <div className="max-w-7xl mx-auto">
              {activeTab === 'dashboard' && (
                <Dashboard
                  stats={stats}
                  trendData={dashboardData}
                  lowStockProducts={lowStockProducts}
                  setActiveTab={setActiveTab}
                  adminOrAbove={adminOrAbove}
                  roleLabel={getRoleLabel(primaryRole, language as 'en' | 'bn')}
                />
              )}
              {activeTab === 'analytics' && adminOrAbove && (
                <Suspense fallback={<div className="admin-panel-card text-center text-sm font-semibold text-slate-500 py-12">Loading Analytics...</div>}>
                  <AnalyticsManager />
                </Suspense>
              )}
              {activeTab === 'products' && <ProductManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'categories' && adminOrAbove && <CategoryManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'brands' && adminOrAbove && <BrandManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'units' && adminOrAbove && <MeasurementUnitManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'deals' && adminOrAbove && <CouponManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'navigation' && adminOrAbove && <NavigationManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'homepage' && adminOrAbove && <HomepageSectionsManager />}
              {activeTab === 'pages' && adminOrAbove && <PagesManager />}
              {activeTab === 'orders' && (
                <OrderManager
                  onViewCustomer={adminOrAbove ? viewCustomer : undefined}
                  onViewOrder={viewOrder}
                />
              )}
              {activeTab === 'customers' && adminOrAbove && <CustomerManager onViewCustomer={viewCustomer} />}
              {activeTab === 'delivery' && adminOrAbove && <DeliveryOperationsManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'staff' && adminOrAbove && <StaffManagement askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'payments' && adminOrAbove && <PaymentManagement />}
              {activeTab === 'config' && adminOrAbove && <ConfigManager />}
              {activeTab === 'branding' && adminOrAbove && <LogoSettingsManager />}
              {activeTab === 'whatsapp' && adminOrAbove && <WhatsAppSettingsManager />}
              {activeTab === 'migration' && superAdmin && <MigrationBackupManager askConfirm={(opts) => setConfirmState(opts)} />}
              {activeTab === 'slides' && adminOrAbove && <BannerManager askConfirm={(opts) => setConfirmState(opts)} />}
            </div>
          </main>
        </div>

        {/* Modals */}
        <CustomerDetailsModal
          customer={selectedCustomer}
          orders={customerOrders}
          onClose={() => setSelectedCustomer(null)}
          onViewOrder={viewOrder}
        />

        <InvoiceModal
          order={selectedOrder}
          onClose={() => setSelectedOrder(null)}
        />

        <Modal
          open={Boolean(confirmState)}
          onClose={() => !confirmBusy && setConfirmState(null)}
          title={confirmState?.title || 'Confirm Action'}
          icon={<AlertTriangle size={18} className="text-red-600" />}
          size="sm"
          zIndexClass="z-[700]"
          closeOnBackdrop={!confirmBusy}
          footer={
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={confirmBusy}
                onClick={() => setConfirmState(null)}
              >
                {language === 'en' ? 'Cancel' : 'বাতিল'}
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={confirmBusy}
                loadingText={language === 'en' ? 'Processing...' : 'অপেক্ষা করুন...'}
                onClick={async () => {
                  if (!confirmState) return;
                  setConfirmBusy(true);
                  try {
                    await confirmState.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmState(null);
                  }
                }}
              >
                {language === 'en' ? 'Confirm' : 'নিশ্চিত করুন'}
              </Button>
            </>
          }
        >
          <p className="text-sm text-slate-600 leading-relaxed">{confirmState?.message}</p>
        </Modal>
      </div>
    </AdminConfirmContext.Provider>
  );
}

function TabButton({ active, onClick, label, icon }: any) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full min-h-[42px] px-3.5 rounded-xl font-semibold text-sm text-left transition-colors flex items-center gap-3 cursor-pointer ${
        active
          ? 'bg-[#2563EB] text-white shadow-xs shadow-[#2563EB]/20'
          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
      }`}
    >
      <span className={`shrink-0 ${active ? 'text-white' : 'text-slate-400'}`}>{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}

function Dashboard({
  stats,
  trendData,
  lowStockProducts,
  setActiveTab,
  adminOrAbove,
  roleLabel,
}: {
  stats: any;
  trendData: any[];
  lowStockProducts: any[];
  setActiveTab: (t: string) => void;
  adminOrAbove: boolean;
  roleLabel: string;
}) {
  const { language, t } = useLanguage();
  return (
    <div className={`space-y-6 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="admin-panel-card flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
            {t('dashboard_overview')}
          </h2>
          <p className="text-slate-500 font-semibold text-xs mt-1">
            {language === 'en'
              ? `Welcome back, ${roleLabel}. System operation is normal.`
              : `স্বাগতম, ${roleLabel}। সিস্টেম স্বাভাবিকভাবে কাজ করছে।`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 w-full sm:w-auto">
          {adminOrAbove && (
            <Button
              variant="outline"
              size="md"
              leftIcon={<BarChart3 size={16} />}
              onClick={() => setActiveTab('analytics')}
              className="flex-1 sm:flex-initial"
            >
              {t('analytics')}
            </Button>
          )}
          <Button
            variant="primary"
            size="md"
            leftIcon={<Receipt size={16} />}
            onClick={() => setActiveTab('orders')}
            className="flex-1 sm:flex-initial"
          >
            {t('manage_orders')}
          </Button>
        </div>
      </div>

      <div className={`grid grid-cols-1 sm:grid-cols-2 ${adminOrAbove ? 'lg:grid-cols-4' : 'lg:grid-cols-2'} gap-4 sm:gap-5`}>
        {adminOrAbove && (
          <StatCard label={t('total_revenue')} value={`৳${stats.sales.toLocaleString()}`} icon={<CreditCard size={20} />} color="text-emerald-600" />
        )}
        <StatCard label={t('total_orders')} value={stats.orders.toLocaleString()} icon={<Receipt size={20} />} color="text-[#2563EB]" />
        <StatCard label={t('live_inventory')} value={stats.products.toLocaleString()} icon={<ShoppingBag size={20} />} color="text-amber-600" />
        {adminOrAbove && (
          <StatCard label={t('active_users')} value={stats.customers.toLocaleString()} icon={<User size={20} />} color="text-indigo-600" />
        )}
      </div>

      <div className={`grid grid-cols-1 ${adminOrAbove ? 'lg:grid-cols-3' : ''} gap-5 sm:gap-6`}>
        {adminOrAbove && (
          <div className="lg:col-span-2 admin-panel-card">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-display text-lg font-bold text-[#0F172A] flex items-center gap-2">
                <BarChart3 size={18} className="text-[#2563EB]" /> {t('sales_performance')}
              </h3>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData}>
                  <defs>
                    <linearGradient id="colorSales" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563EB" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#2563EB" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 600, fill: '#94a3b8' }} dy={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fontWeight: 600, fill: '#94a3b8' }} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0F172A', borderRadius: '12px', border: 'none', color: '#fff', fontSize: '12px' }}
                    itemStyle={{ color: '#38BDF8', fontWeight: 'bold', fontSize: '12px' }}
                  />
                  <Area type="monotone" dataKey="sales" stroke="#2563EB" strokeWidth={3} fillOpacity={1} fill="url(#colorSales)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        <div className="admin-panel-card flex flex-col">
          <h3 className="font-display text-lg font-bold text-[#0F172A] mb-5 flex items-center gap-2">
            <AlertTriangle size={18} className="text-amber-500" /> {t('stock_alerts')}
          </h3>
          <div className="space-y-3 flex-1">
            {lowStockProducts.length > 0 ? lowStockProducts.map((item: any) => (
              <StockAlertCard
                key={item.id}
                item={language === 'en' ? item.name : (item.name_bn || item.name)}
                stock={Number(item.available_qty ?? item.stock ?? 0)}
                totalStock={Number(item.stock_qty ?? item.stock ?? 0)}
                reserved={Number(item.reserved_qty ?? 0)}
                unit={item.unit || (language === 'en' ? 'pcs' : 'টি')}
                onRestock={() => setActiveTab('products')}
              />
            )) : (
              <div className="p-5 bg-emerald-50/70 rounded-2xl border border-emerald-200/70 text-center">
                <p className="text-xs font-bold text-emerald-700">
                  {language === 'en' ? 'All active SKUs are sufficiently stocked.' : 'সব সক্রিয় পণ্যের পর্যাপ্ত স্টক রয়েছে।'}
                </p>
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="md"
            fullWidth
            onClick={() => setActiveTab('products')}
            className="mt-5"
          >
            {language === 'en' ? 'Full Inventory Control' : 'সম্পূর্ণ ইনভেন্টরি কন্ট্রোল'}
          </Button>
        </div>
      </div>
    </div>
  );
}

function StockAlertCard({ item, stock, totalStock, reserved, unit, onRestock }: any) {
  const { language } = useLanguage();
  return (
    <div className={`flex items-center justify-between gap-3 p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 hover:border-[#2563EB]/30 transition-colors ${language === 'bn' ? 'font-bn' : ''}`}>
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-1 h-8 bg-amber-500 rounded-full shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-800 truncate">{item}</p>
          <p className="text-[11px] text-slate-500 font-semibold mt-0.5 tabular-nums">
            {language === 'en' ? 'Available' : 'উপলব্ধ'}: {stock} {unit} · Stock: {totalStock} · Reserved: {reserved}
          </p>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onRestock}
      >
        {language === 'en' ? 'Restock' : 'স্টক বাড়ান'}
      </Button>
    </div>
  );
}

function StatCard({ label, value, icon, color, trend }: any) {
  return (
    <div className="admin-panel-card hover:shadow-md transition-all">
      <div className="flex items-center justify-between mb-4">
        <div className={`${color} bg-slate-50 border border-slate-100 w-11 h-11 rounded-xl flex items-center justify-center`}>
          {icon}
        </div>
        {trend && (
          <Badge variant={String(trend).startsWith('+') ? 'success' : 'danger'}>
            {trend}
          </Badge>
        )}
      </div>
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">{label}</p>
      <p className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight tabular-nums">{value}</p>
    </div>
  );
}

export function CollectionManager({ path }: { path: string; fields?: any[] }) {
  if (path === 'heroSlides' || path === 'banners') {
    return <BannerManager />;
  }
  const [items, setItems] = useState<any[]>([]);
  useEffect(() => {
    return cmsApiService.subscribeCollection(path, setItems);
  }, [path]);
  return (
    <div className="admin-panel-card space-y-5">
      <h3 className="font-display text-xl font-bold capitalize text-[#0F172A]">{path} Management ({items.length})</h3>
      <div className="space-y-2.5">
        {items.map((item) => (
          <div key={item.id} className="p-3.5 bg-slate-50 rounded-xl flex items-center justify-between border border-slate-200/80">
            <span className="font-semibold text-sm text-slate-800">{item.title || item.name || item.id}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CustomerDetailsModal({ customer, orders, onClose, onViewOrder }: any) {
  return (
    <Modal
      open={Boolean(customer)}
      onClose={onClose}
      title={customer?.name || 'Customer Details'}
      subtitle={customer?.email || undefined}
      icon={<User size={18} />}
      size="2xl"
      zIndexClass="z-[800]"
    >
      {customer && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80 text-xs">
            <div>
              <span className="text-slate-500 block font-semibold">Email</span>
              <span className="font-bold text-slate-900 break-all">{customer.email || 'N/A'}</span>
            </div>
            <div>
              <span className="text-slate-500 block font-semibold">Phone</span>
              <span className="font-bold text-slate-900 tabular-nums">{customer.phone || customer.phoneNumber || 'N/A'}</span>
            </div>
            <div>
              <span className="text-slate-500 block font-semibold">Address</span>
              <span className="font-bold text-slate-900">{customer.address || 'N/A'}</span>
            </div>
          </div>

          <div>
            <h4 className="font-display text-base font-bold text-[#0F172A] mb-3 tabular-nums">
              Customer Orders ({orders.length})
            </h4>
            {orders.length === 0 ? (
              <EmptyState title="No orders found" description="This customer has not placed any orders yet." />
            ) : (
              <div className="space-y-2.5">
                {orders.map((o: any) => (
                  <div
                    key={o.id}
                    className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-bold text-sm text-slate-900 tabular-nums">#{(o.orderNumber || o.id || '').toUpperCase()}</p>
                      <p className="text-xs text-slate-500 tabular-nums">৳{Number(o.total || 0).toLocaleString()} • {o.status}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => onViewOrder(o)}>
                      View Invoice
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function InvoiceModal({ order, onClose }: any) {
  const invoiceRef = useRef<any>(null);
  const { brandName, desktopLogoUrl, logoSettings } = useLogo();
  return (
    <Modal
      open={Boolean(order)}
      onClose={onClose}
      title={order ? `Order Invoice #${(order.orderNumber || order.id || '').toUpperCase()}` : 'Invoice'}
      icon={<Receipt size={18} />}
      size="3xl"
      zIndexClass="z-[800]"
      headerActions={
        order ? (
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Download size={14} />}
              onClick={() => invoiceRef.current?.handleDownload()}
            >
              <span className="hidden sm:inline">Download PDF</span>
              <span className="sm:hidden">PDF</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<Printer size={14} />}
              onClick={() => invoiceRef.current?.handlePrint()}
            >
              <span className="hidden sm:inline">Print</span>
            </Button>
          </div>
        ) : null
      }
    >
      {order && (
        <ProfessionalInvoice
          ref={invoiceRef}
          order={order}
          companyInfo={{
            name: brandName.toUpperCase(),
            logo_url: desktopLogoUrl || '',
            address: (logoSettings?.office_address || logoSettings?.address) || 'Madani Avenue, Vatara, Dhaka-1212',
            phone: (logoSettings?.phone_number || logoSettings?.phone) || '01996321472',
            email: (logoSettings?.support_email || logoSettings?.email) || 'alphatechaaj@gmail.com'
          }}
          language="en"
        />
      )}
    </Modal>
  );
}
