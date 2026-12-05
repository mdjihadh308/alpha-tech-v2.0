import React, { useState, useEffect, Suspense, lazy } from 'react';
import TopBar from '@/components/layout/TopBar';
import Header from '@/components/layout/Header';
import Navbar from '@/components/layout/Navbar';
import Hero from '@/components/home/Hero';
import Categories from '@/components/home/Categories';
import Products from '@/components/home/Products';
import Deals from '@/components/home/Deals';
import BrandShowcase from '@/components/home/BrandShowcase';
import WhatsAppBanner from '@/components/home/WhatsAppBanner';
import WhyChooseUs from '@/components/home/WhyChooseUs';
import Footer from '@/components/layout/Footer';
import { motion, useScroll, useSpring, AnimatePresence } from 'motion/react';
import {
  LayoutGrid,
  Settings,
  SlidersHorizontal,
  X,
  ShoppingBag,
  Heart,
  Sparkles,
  Zap,
  Store,
  Headset,
  Monitor,
  ArrowLeft,
  ArrowRight,
  PackageOpen,
  ChevronDown,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';

import { ShopProvider, useShop } from '@/context/ShopContext';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { isStaffRole } from '@/lib/rbac';
import { ToastProvider } from '@/context/ToastContext';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { LogoProvider, useLogo, BrandLogoMark } from '@/context/LogoContext';
import { StoreDataProvider, useStoreData } from '@/context/StoreDataContext';
import { DynamicLucideIcon } from '@/lib/lucideIconMap';
import { Product, CartItem } from '@/types';
import type { ConfirmedOrderSummary } from '@/components/checkout/Checkout';
import AuthModal from '@/components/auth/AuthModal';
import BottomNav from '@/components/layout/BottomNav';
import WhatsAppButton from '@/components/common/WhatsAppButton';
import { Button, IconButton, EmptyState } from '@/components/ui';

const AdminPanel = lazy(() => import('@/components/admin/AdminPanel'));
const Checkout = lazy(() => import('@/components/checkout/Checkout'));
const ProductDetails = lazy(() => import('@/components/product/ProductDetails'));
const AllCategories = lazy(() => import('@/components/home/AllCategories'));
const AllProducts = lazy(() => import('@/components/home/AllProducts'));
const AboutUsPage = lazy(() => import('@/components/pages/AboutUsPage'));
const ContactUsPage = lazy(() => import('@/components/pages/ContactUsPage'));
const ProfilePage = lazy(() => import('@/components/profile/ProfilePage'));
const Orders = lazy(() => import('@/components/orders/Orders'));
const OrderConfirmation = lazy(() => import('@/components/checkout/OrderConfirmation'));
const FilterSidebar = lazy(() => import('@/components/home/FilterSidebar'));
const CartDrawer = lazy(() => import('@/components/cart/CartDrawer'));
const WishlistDrawer = lazy(() => import('@/components/wishlist/WishlistDrawer'));
const ProductQuickView = lazy(() => import('@/components/product/ProductQuickView'));
const AppOpeningNotice = lazy(() => import('@/components/common/AppOpeningNotice'));

function PageFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center p-12">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-3 border-slate-200 border-t-[#2563EB] animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Loading...</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <ToastProvider>
        <AuthProvider>
          <LogoProvider>
            <StoreDataProvider>
              <ShopProvider>
                <MainApp />
                <AuthModal />
              </ShopProvider>
            </StoreDataProvider>
          </LogoProvider>
        </AuthProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}

function MainApp() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 100,
    damping: 30,
    restDelta: 0.001,
  });

  const { language, t } = useLanguage();
  const { brandName, brandFirstWord, brandRestWords } = useLogo();
  const { requireAuth, backendUser, openAuthModal, isAuthModalOpen } = useAuth();
  const { categories, categoriesLoading, categoriesError, retrySync, products, siteConfig } = useStoreData();
  const isAdmin = isStaffRole(backendUser?.roles);

  const [currentPathname, setCurrentPathname] = useState<string>(() => {
    if (typeof window === 'undefined') return '/';
    return window.location.pathname.replace(/\/+$/, '') || '/';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncPath = () => {
      const clean = window.location.pathname.replace(/\/+$/, '') || '/';
      setCurrentPathname(clean);
      if (clean === '/checkout') {
        setCurrentPage('checkout');
      } else {
        setCurrentPage((prev) => (prev === 'checkout' ? 'home' : prev));
      }
    };
    window.addEventListener('popstate', syncPath);
    if (window.location.pathname.replace(/\/+$/, '') === '/reset-password') {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token')?.trim();
      if (token) {
        openAuthModal({ mode: 'reset', resetToken: token });
        window.history.replaceState({}, document.title, '/');
        setCurrentPathname('/');
      }
    }
    return () => window.removeEventListener('popstate', syncPath);
  }, [openAuthModal]);

  const [showAdmin, setShowAdmin] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [hasOpenedCart, setHasOpenedCart] = useState(false);
  const [wishlistOpen, setWishlistOpen] = useState(false);
  const [hasOpenedWishlist, setHasOpenedWishlist] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedMobileCatId, setExpandedMobileCatId] = useState<string | null>(null);
  const [expandedMobileSubId, setExpandedMobileSubId] = useState<string | null>(null);

  useEffect(() => {
    if (cartOpen) setHasOpenedCart(true);
  }, [cartOpen]);

  useEffect(() => {
    if (wishlistOpen) setHasOpenedWishlist(true);
  }, [wishlistOpen]);

  useEffect(() => {
    if (!menuOpen && !filterOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (filterOpen) setFilterOpen(false);
        else if (menuOpen) setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen, filterOpen]);

  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [hasOpenedQuickView, setHasOpenedQuickView] = useState(false);

  useEffect(() => {
    if (quickViewProduct) setHasOpenedQuickView(true);
  }, [quickViewProduct]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedSubcategory, setSelectedSubcategory] = useState('All');
  const [productCount, setProductCount] = useState<number>(0);
  const [selectedBrand, setSelectedBrand] = useState('All');
  const [priceRange, setPriceRange] = useState<[number, number]>([0, 200000]);
  const [dietaryPrefs, setDietaryPrefs] = useState<string[]>([]);
  const [externalFilter, setExternalFilter] = useState('All');

  const [currentPage, setCurrentPage] = useState<
    | 'home'
    | 'checkout'
    | 'order-confirmation'
    | 'orders'
    | 'product-details'
    | 'category-view'
    | 'daily-deals'
    | 'new-arrivals'
    | 'flash-sale'
    | 'profile'
    | 'all-categories'
    | 'all-products'
    | 'about-us'
    | 'contact-us'
  >(() => {
    if (typeof window !== 'undefined') {
      const clean = window.location.pathname.replace(/\/+$/, '') || '/';
      if (clean === '/checkout') return 'checkout';
    }
    return 'home';
  });
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [lastOrderDetails, setLastOrderDetails] = useState<ConfirmedOrderSummary | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const navigateToProduct = (product: Product) => {
    setSelectedProduct(product);
    setCurrentPage('product-details');
    window.scrollTo(0, 0);
  };

  const handleCategorySelect = (cat: string, subcat: string = 'All', brand: string = 'All') => {
    setSelectedCategory(cat);
    setSelectedSubcategory(subcat);
    setExternalFilter('All');
    setSelectedBrand(brand);
    setDietaryPrefs([]);
    setPriceRange([0, 200000]);
    if (cat === 'All' && subcat === 'All' && brand === 'All') {
      setCurrentPage('all-categories');
    } else {
      setCurrentPage('category-view');
    }
    window.scrollTo(0, 0);
  };

  const [checkoutItem, setCheckoutItem] = useState<CartItem | null>(() => {
    if (typeof window === 'undefined') return null;
    const clean = window.location.pathname.replace(/\/+$/, '') || '/';
    if (clean !== '/checkout') return null;
    try {
      const saved = sessionStorage.getItem('alpha_direct_checkout_item');
      if (!saved) return null;
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && typeof parsed.id === 'string' && parsed.id.trim().length > 0) {
        return parsed as CartItem;
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (currentPage === 'checkout' && cleanPath !== '/checkout') {
      window.history.pushState({}, document.title, '/checkout');
      setCurrentPathname('/checkout');
    } else if (currentPage !== 'checkout' && cleanPath === '/checkout') {
      window.history.replaceState({}, document.title, '/');
      setCurrentPathname('/');
    }
  }, [currentPage]);

  const handleExternalFilter = (filter: string) => {
    setExternalFilter(filter);
    setSelectedCategory('All');
    setSelectedSubcategory('All');
    setSelectedBrand('All');
    setDietaryPrefs([]);
    setPriceRange([0, 200000]);
    if (filter === 'Daily Deals') {
      setCurrentPage('daily-deals');
      window.scrollTo(0, 0);
    } else if (filter === 'New Arrivals') {
      setCurrentPage('new-arrivals');
      window.scrollTo(0, 0);
    } else if (filter === 'Flash Sale') {
      setCurrentPage('flash-sale');
      window.scrollTo(0, 0);
    } else {
      setCurrentPage('home');
      setTimeout(() => {
        const targetId = filter === 'All' ? 'categories' : 'featured-products';
        const element = document.getElementById(targetId);
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    }
  };

  const navigateToCheckout = (item?: CartItem) => {
    const validItem =
      item &&
      typeof item === 'object' &&
      !('nativeEvent' in item) &&
      typeof (item as any).id === 'string' &&
      (item as any).id.trim().length > 0
        ? item
        : null;
    setCheckoutItem(validItem);
    try {
      if (validItem) {
        sessionStorage.setItem('alpha_direct_checkout_item', JSON.stringify(validItem));
      } else {
        sessionStorage.removeItem('alpha_direct_checkout_item');
      }
    } catch {
      // ignore storage errors
    }
    setCartOpen(false);
    setQuickViewProduct(null);
    setCurrentPage('checkout');
    window.scrollTo(0, 0);
  };

  const handleOrderSuccess = (orderId: string, details?: ConfirmedOrderSummary) => {
    setLastOrderId(orderId);
    setLastOrderDetails(details || null);
    setCheckoutItem(null);
    try {
      sessionStorage.removeItem('alpha_direct_checkout_item');
    } catch {
      // ignore
    }
    setCurrentPage('order-confirmation');
    window.scrollTo(0, 0);
  };

  const resetToHome = () => {
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.replaceState({}, document.title, '/');
      setCurrentPathname('/');
    }
    setCurrentPage('home');
    setSelectedCategory('All');
    setSelectedSubcategory('All');
    setSelectedBrand('All');
    setDietaryPrefs([]);
    setPriceRange([0, 200000]);
    setExternalFilter('All');
    setSearchQuery('');
  };

  const isHomepage =
    currentPathname === '/' &&
    currentPage === 'home' &&
    externalFilter === 'All' &&
    searchQuery.trim() === '' &&
    !showAdmin &&
    !cartOpen &&
    !wishlistOpen &&
    !isAuthModalOpen &&
    !quickViewProduct &&
    !menuOpen &&
    !filterOpen;

  const effectiveCategories = categories;
  const activeCategoryObj = effectiveCategories.find(
    (c: any) => c.name?.toLowerCase() === selectedCategory.toLowerCase()
  );
  const activeSubcategoryItems = (activeCategoryObj?.subcategoryItems || [])
    .filter((s: any) => s.enabled !== false)
    .sort((a: any, b: any) => Number(a.order ?? 99) - Number(b.order ?? 99));
  const activeSubcategoryObj = activeSubcategoryItems.find(
    (s: any) => s.name?.toLowerCase() === selectedSubcategory.toLowerCase()
  );
  const activeSubcategoryBrands = (activeSubcategoryObj?.brands || [])
    .filter((b: any) => b.enabled !== false)
    .sort((a: any, b: any) => Number(a.order ?? 99) - Number(b.order ?? 99));
  const displayCategoryName =
    language === 'bn' && activeCategoryObj?.name_bn
      ? activeCategoryObj.name_bn
      : selectedCategory === 'All'
        ? t('all')
        : selectedCategory;
  const effectiveSelectedProduct = selectedProduct
    ? products.find((p) => p.id === selectedProduct.id) || selectedProduct
    : null;

  return (
    <div className="min-h-screen flex flex-col selection:bg-[#2563EB] selection:text-white bg-[#F8FAFC] overflow-x-clip">
      {/* Scroll Progress Bar */}
      <motion.div className="fixed top-0 left-0 right-0 h-1 bg-[#2563EB] z-[60] origin-left" style={{ scaleX }} />

      {/* Drawers & Modals */}
      <AnimatePresence>
        {showAdmin && (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-[120] bg-white/95 backdrop-blur-sm flex items-center justify-center">
                <PageFallback />
              </div>
            }
          >
            <AdminPanel onClose={() => setShowAdmin(false)} isAdmin={isAdmin} />
          </Suspense>
        )}
      </AnimatePresence>

      {hasOpenedCart && (
        <Suspense fallback={null}>
          <CartDrawer isOpen={cartOpen} onClose={() => setCartOpen(false)} onCheckout={() => navigateToCheckout()} />
        </Suspense>
      )}
      {hasOpenedWishlist && (
        <Suspense fallback={null}>
          <WishlistDrawer isOpen={wishlistOpen} onClose={() => setWishlistOpen(false)} />
        </Suspense>
      )}
      {hasOpenedQuickView && (
        <Suspense fallback={null}>
          <ProductQuickView product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
        </Suspense>
      )}

      {/* Mobile Nav Drawer */}
      <AnimatePresence>
        {menuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] md:hidden"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 w-[85%] max-w-sm bg-white z-[101] md:hidden overflow-y-auto p-6 sm:p-8 shadow-2xl flex flex-col"
            >
              <div className="flex items-center justify-between mb-8">
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogoMark
                    variant="mobile"
                    containerClassName="h-10 min-w-10 max-w-[140px] rounded-xl bg-white border border-slate-200/80 p-1 flex items-center justify-center shadow-xs shrink-0 overflow-hidden"
                    fallbackClassName="w-10 h-10 bg-[#2563EB] rounded-xl flex items-center justify-center shadow-md shadow-[#2563EB]/25 text-white shrink-0"
                    fallbackIcon="devices"
                    fallbackIconSize={20}
                  />
                  <div className="flex flex-col leading-none min-w-0">
                    <span className="text-lg font-black tracking-tight text-[#0F172A] truncate">
                      {brandFirstWord}
                    </span>
                    {brandRestWords && (
                      <span className="text-[11px] font-black tracking-tight text-[#2563EB] mt-0.5 truncate">
                        {brandRestWords}
                      </span>
                    )}
                  </div>
                </div>
                <IconButton
                  variant="outline"
                  size="md"
                  aria-label="Close navigation menu"
                  onClick={() => setMenuOpen(false)}
                >
                  <X size={18} />
                </IconButton>
              </div>

              <nav className="flex flex-col gap-1.5">
                <MobileNavLink
                  label={t('home')}
                  icon={<ShoppingBag size={18} />}
                  onClick={() => {
                    resetToHome();
                    setMenuOpen(false);
                  }}
                />
                <MobileNavLink
                  label={language === 'en' ? 'Shop' : 'শপ'}
                  icon={<Store size={18} />}
                  onClick={() => {
                    setCurrentPage('all-products');
                    setMenuOpen(false);
                    window.scrollTo(0, 0);
                  }}
                />
                <MobileNavLink
                  label={t('my_wishlist')}
                  icon={<Heart size={18} />}
                  onClick={() => {
                    setWishlistOpen(true);
                    setMenuOpen(false);
                  }}
                />
                <MobileNavLink
                  label={t('my_orders')}
                  icon={<LayoutGrid size={18} />}
                  onClick={() => {
                    setMenuOpen(false);
                    requireAuth(() => setCurrentPage('orders'));
                  }}
                />
                <MobileNavLink
                  label={language === 'en' ? 'About Our Store' : 'আমাদের সম্পর্কে'}
                  icon={<SlidersHorizontal size={18} />}
                  onClick={() => {
                    setCurrentPage('about-us');
                    setMenuOpen(false);
                  }}
                />
                <MobileNavLink
                  label={language === 'en' ? 'Contact & Location' : 'যোগাযোগ ও ল্যাব ঠিকানা'}
                  icon={<Headset size={18} />}
                  onClick={() => {
                    setCurrentPage('contact-us');
                    setMenuOpen(false);
                  }}
                />

                <div className="h-[1px] bg-slate-100 my-3" />
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-3 mb-1.5">
                  {language === 'en' ? 'Departments & Brands' : 'বিভাগ ও ব্র্যান্ড'}
                </p>
                {categoriesLoading && effectiveCategories.length === 0 ? (
                  <div className="space-y-1.5 px-2">
                    {[1, 2, 3].map((i) => (
                      <div key={i} className="h-10 rounded-md bg-slate-100 animate-pulse" />
                    ))}
                  </div>
                ) : categoriesError && effectiveCategories.length === 0 ? (
                  <div className="mx-2 p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertCircle size={14} />
                      <span>{language === 'en' ? 'Failed to load categories' : 'ক্যাটাগরি লোড হয়নি'}</span>
                    </div>
                    <Button variant="outline" size="sm" onClick={retrySync} leftIcon={<RefreshCw size={12} />}>
                      {language === 'en' ? 'Retry' : 'আবার চেষ্টা'}
                    </Button>
                  </div>
                ) : effectiveCategories.length === 0 ? (
                  <p className="text-xs text-slate-400 px-3 py-2">
                    {language === 'en' ? 'No categories configured.' : 'কোনো ক্যাটাগরি নেই।'}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1">
                    {effectiveCategories
                      .filter((cat) => {
                        const cfg =
                          siteConfig.navigation?.categorySettings?.[cat.id] ||
                          (cat.slug ? siteConfig.navigation?.categorySettings?.[cat.slug] : undefined);
                        return cat.enabled !== false && cfg?.showInNav !== false;
                      })
                      .sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99))
                      .map((cat) => {
                        const catKey = cat.id || cat.name;
                        const isCatExpanded = expandedMobileCatId === catKey;
                        const navIcon =
                          siteConfig.navigation?.categorySettings?.[cat.id]?.icon ||
                          (cat.slug ? siteConfig.navigation?.categorySettings?.[cat.slug]?.icon : undefined);
                        const subs =
                          cat.subcategoryItems && cat.subcategoryItems.length > 0
                            ? cat.subcategoryItems
                                .filter((s) => s.enabled !== false)
                                .sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99))
                            : (cat.subcategories || []).map((name, idx) => ({
                                id: `${catKey}-sub-${idx}`,
                                category_id: catKey,
                                slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                                name,
                                order: idx + 1,
                                enabled: true,
                                brands: [],
                              }));

                        return (
                          <div key={catKey} className="rounded-md border border-slate-200/80 overflow-hidden bg-slate-50/40">
                            <div className="flex items-stretch">
                              <button
                                type="button"
                                onClick={() => {
                                  handleCategorySelect(cat.name);
                                  setMenuOpen(false);
                                }}
                                className="flex-1 min-h-[44px] px-3 py-2 text-left text-sm font-semibold text-slate-800 hover:text-[#2563EB] flex items-center gap-2 min-w-0 cursor-pointer"
                              >
                                {navIcon && (
                                  <DynamicLucideIcon name={navIcon} size={15} className="text-[#2563EB] shrink-0" />
                                )}
                                <span className="truncate">
                                  {language === 'en' ? cat.name : cat.name_bn || cat.name}
                                </span>
                              </button>
                              {subs.length > 0 && (
                                <button
                                  type="button"
                                  aria-expanded={isCatExpanded}
                                  aria-label={`Expand ${cat.name}`}
                                  onClick={() => {
                                    setExpandedMobileCatId((prev) => (prev === catKey ? null : catKey));
                                    setExpandedMobileSubId(null);
                                  }}
                                  className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-[#2563EB] cursor-pointer shrink-0"
                                >
                                  <ChevronDown
                                    size={16}
                                    className={isCatExpanded ? 'rotate-180 text-[#2563EB]' : ''}
                                  />
                                </button>
                              )}
                            </div>

                            {isCatExpanded && subs.length > 0 && (
                              <div className="bg-white border-t border-slate-100 pl-3 divide-y divide-slate-100">
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleCategorySelect(cat.name);
                                    setMenuOpen(false);
                                  }}
                                  className="w-full min-h-[40px] px-2.5 py-2 text-left text-xs font-semibold text-[#2563EB] hover:underline flex items-center justify-between cursor-pointer"
                                >
                                  <span>{language === 'en' ? `View All ${cat.name}` : `সব ${cat.name_bn || cat.name}`}</span>
                                  <ArrowRight size={13} />
                                </button>
                                {subs.map((sub) => {
                                  const subKey = sub.id || sub.name;
                                  const isSubExpanded = expandedMobileSubId === subKey;
                                  const subBrands = (sub.brands || [])
                                    .filter((b) => b.enabled !== false)
                                    .sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99));

                                  return (
                                    <div key={subKey}>
                                      <div className="flex items-stretch">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            handleCategorySelect(cat.name, sub.name);
                                            setMenuOpen(false);
                                          }}
                                          className="flex-1 min-h-[42px] px-2.5 py-2 text-left text-xs font-semibold text-slate-700 hover:text-[#2563EB] truncate cursor-pointer"
                                        >
                                          {language === 'en' ? sub.name : sub.name_bn || sub.name}
                                        </button>
                                        {subBrands.length > 0 && (
                                          <button
                                            type="button"
                                            aria-expanded={isSubExpanded}
                                            aria-label={`Expand ${sub.name} brands`}
                                            onClick={() =>
                                              setExpandedMobileSubId((prev) => (prev === subKey ? null : subKey))
                                            }
                                            className="min-w-[42px] min-h-[42px] flex items-center justify-center text-slate-400 hover:text-[#2563EB] cursor-pointer shrink-0"
                                          >
                                            <ChevronDown
                                              size={14}
                                              className={isSubExpanded ? 'rotate-180 text-[#2563EB]' : ''}
                                            />
                                          </button>
                                        )}
                                      </div>

                                      {isSubExpanded && subBrands.length > 0 && (
                                        <div className="px-2.5 pb-2.5 pt-1 flex flex-wrap gap-1.5 bg-slate-50/70">
                                          {subBrands.map((brand) => (
                                            <button
                                              key={brand.id || brand.name}
                                              type="button"
                                              onClick={() => {
                                                handleCategorySelect(cat.name, sub.name, brand.name);
                                                setMenuOpen(false);
                                              }}
                                              className="min-h-[34px] px-2.5 py-1 rounded-sm bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB] cursor-pointer"
                                            >
                                              {language === 'en' ? brand.name : brand.name_bn || brand.name}
                                            </button>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}

                <div className="h-[1px] bg-slate-100 my-3" />
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest px-3 mb-1">
                  {t('featured')}
                </p>
                <div className="flex flex-col gap-1">
                  <MobileNavLink
                    label={t('daily_deals')}
                    onClick={() => {
                      handleExternalFilter('Daily Deals');
                      setMenuOpen(false);
                    }}
                  />
                  <MobileNavLink
                    label={t('new_arrivals')}
                    onClick={() => {
                      handleExternalFilter('New Arrivals');
                      setMenuOpen(false);
                    }}
                  />
                  <MobileNavLink
                    label={t('flash_sale')}
                    onClick={() => {
                      handleExternalFilter('Flash Sale');
                      setMenuOpen(false);
                    }}
                  />
                </div>
              </nav>

              <div className="mt-auto pt-8">
                <Button
                  variant={isAdmin ? 'primary' : 'outline'}
                  size="lg"
                  fullWidth
                  leftIcon={<Settings size={18} />}
                  onClick={() => {
                    setShowAdmin(true);
                    setMenuOpen(false);
                  }}
                  className="mb-4 justify-start"
                >
                  {t('admin_panel')}
                </Button>
                <p className="text-xs text-slate-400 text-center font-medium">
                  © {new Date().getFullYear()} {brandName}. All rights reserved.
                </p>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Mobile Filter Drawer */}
      <AnimatePresence>
        {filterOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setFilterOpen(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[100] lg:hidden"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed inset-y-0 left-0 w-[85%] max-w-sm bg-slate-50 z-[101] lg:hidden overflow-y-auto p-5 shadow-2xl"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xl font-extrabold text-slate-900">
                  {language === 'en' ? 'Filters' : 'ফিল্টার'}
                </h3>
                <IconButton
                  variant="outline"
                  size="md"
                  aria-label="Close filters"
                  onClick={() => setFilterOpen(false)}
                >
                  <X size={18} />
                </IconButton>
              </div>
              <Suspense fallback={<PageFallback />}>
                <FilterSidebar
                  categories={effectiveCategories}
                  selectedCategory={selectedCategory}
                  selectedSubcategory={selectedSubcategory}
                  onCategoryChange={(cat) => {
                    handleCategorySelect(cat);
                    setFilterOpen(false);
                  }}
                  onSubcategoryChange={(sub) => {
                    setSelectedSubcategory(sub);
                    setFilterOpen(false);
                  }}
                  selectedBrand={selectedBrand}
                  onBrandChange={setSelectedBrand}
                  priceRange={priceRange}
                  onPriceChange={setPriceRange}
                  dietaryPrefs={dietaryPrefs}
                  onDietaryChange={setDietaryPrefs}
                />
              </Suspense>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Top Navigation Layer (direct children so sticky Header & Navbar track full scroll) */}
      <TopBar />
      <Header
        onCartToggle={() => setCartOpen(true)}
        onWishlistToggle={() => setWishlistOpen(true)}
        onMenuToggle={() => setMenuOpen(true)}
        onSearch={(q) => {
          setSearchQuery(q);
          if (
            q.trim() !== '' &&
            !['home', 'category-view', 'daily-deals', 'new-arrivals', 'flash-sale', 'all-products'].includes(
              currentPage
            )
          ) {
            setCurrentPage('home');
          }
        }}
        onHomeClick={resetToHome}
        onOrdersClick={() => requireAuth(() => setCurrentPage('orders'))}
        onProfileClick={() => requireAuth(() => setCurrentPage('profile'))}
        isAdmin={isAdmin}
        onAdminClick={() => setShowAdmin(true)}
      />
      <Navbar
        onHomeClick={resetToHome}
        onOrdersClick={() => requireAuth(() => setCurrentPage('orders'))}
        onFilterSelect={handleExternalFilter}
        activeFilter={externalFilter === 'All' ? currentPage : externalFilter}
        selectedCategory={currentPage === 'category-view' ? selectedCategory : undefined}
        onCategoryClick={handleCategorySelect}
        onProductClick={navigateToProduct}
        onPageSelect={(page) => {
          setCurrentPage(page);
          window.scrollTo(0, 0);
        }}
      />

      {/* Main Content */}
      <main className="flex-grow pb-24 md:pb-0">
        {currentPage === 'home' ? (
          <div className="flex flex-col">
            <Hero
              onShopClick={() => {
                const el = document.getElementById('deals') || document.getElementById('featured-products');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              onCategoryClick={handleCategorySelect}
              onNavigateUrl={(rawUrl, banner) => {
                const trimmed = rawUrl.trim();
                if (trimmed.startsWith('#')) {
                  const target = document.getElementById(trimmed.slice(1));
                  if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    return;
                  }
                }

                const [pathPart, queryPart] = trimmed.split('?');
                const normalizedPath = pathPart.replace(/\/+$/, '') || '/';
                const params = new URLSearchParams(queryPart || '');
                const categoryQuery = params.get('category');
                const subcategoryQuery = params.get('subcategory') || 'All';
                const brandQuery = params.get('brand') || 'All';

                if (categoryQuery) {
                  handleCategorySelect(categoryQuery, subcategoryQuery, brandQuery);
                  return;
                }

                if (normalizedPath.startsWith('/category/')) {
                  const catSegment = decodeURIComponent(normalizedPath.slice('/category/'.length));
                  const matchedCat = categories.find(
                    (c) =>
                      c.id === catSegment ||
                      c.slug?.toLowerCase() === catSegment.toLowerCase() ||
                      c.name.toLowerCase() === catSegment.toLowerCase()
                  );
                  handleCategorySelect(matchedCat?.name || catSegment);
                  return;
                }

                const routeMap: Record<string, typeof currentPage> = {
                  '/': 'home',
                  '/home': 'home',
                  '/daily-deals': 'daily-deals',
                  '/deals': 'daily-deals',
                  '/new-arrivals': 'new-arrivals',
                  '/flash-sale': 'flash-sale',
                  '/all-categories': 'all-categories',
                  '/categories': 'all-categories',
                  '/all-products': 'all-products',
                  '/products': 'all-products',
                  '/shop': 'all-products',
                  '/about': 'about-us',
                  '/about-us': 'about-us',
                  '/contact': 'contact-us',
                  '/contact-us': 'contact-us',
                };

                const targetPage = routeMap[normalizedPath.toLowerCase()];
                if (targetPage) {
                  setCurrentPage(targetPage);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  return;
                }

                if (normalizedPath === '/orders') {
                  requireAuth(() => setCurrentPage('orders'));
                  return;
                }

                if (normalizedPath === '/profile') {
                  requireAuth(() => setCurrentPage('profile'));
                  return;
                }

                if (banner.categoryId) {
                  const matchedCat = categories.find(
                    (c) => c.id === banner.categoryId || c.slug === banner.categoryId || c.name === banner.categoryId
                  );
                  handleCategorySelect(matchedCat?.name || banner.categoryId);
                  return;
                }

                window.location.assign(trimmed);
              }}
            />

            <Categories
              categories={categories}
              selectedCategory={selectedCategory}
              onCategoryClick={handleCategorySelect}
            />

            <Deals
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
            />

            <Products
              searchQuery={searchQuery}
              selectedCategory={selectedCategory}
              selectedBrand={selectedBrand}
              priceRange={priceRange}
              dietaryPrefs={dietaryPrefs}
              externalFilter={externalFilter}
              onQuickView={setQuickViewProduct}
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
              onCountUpdate={(count) => setProductCount(count)}
              onBrowseAll={() => setCurrentPage('all-products')}
            />


            <BrandShowcase
              selectedBrand={selectedBrand}
              onBrandClick={(brand) => {
                setSelectedBrand(brand);
                const el = document.getElementById('featured-products');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
            />

            <WhatsAppBanner />
            <WhyChooseUs />
          </div>
        ) : currentPage === 'daily-deals' ? (
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-10">
            <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-6 bg-white p-6 md:p-10 rounded-3xl border border-slate-200/80 shadow-xs">
              <div>
                <h2
                  className={`text-3xl sm:text-4xl md:text-5xl font-black text-[#0F172A] leading-tight mb-3 text-center md:text-left ${
                    language === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {language === 'en' ? "Today's " : ''}
                  <span className="text-[#2563EB] italic">{t('daily_deals')}</span>
                </h2>
                <p
                  className={`text-slate-600 text-sm sm:text-base font-medium text-center md:text-left max-w-lg ${
                    language === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {language === 'en'
                    ? 'Exclusive tech discounts and peripheral deals. Limited stock available with official warranty.'
                    : 'বিশেষ মূল্যে আসল প্রযুক্তি পণ্য ও গ্যাজেট। অফিসিয়াল ওয়ারেন্টি সহ সীমিত স্টক।'}
                </p>
              </div>
              <div className="w-20 h-20 md:w-28 md:h-28 bg-sky-50 border border-[#38BDF8]/30 rounded-full flex items-center justify-center shrink-0 text-[#2563EB]">
                <Monitor size={40} strokeWidth={1.8} />
              </div>
            </div>
            <Products
              searchQuery={searchQuery}
              selectedCategory="All"
              selectedBrand="All"
              priceRange={[0, 200000]}
              dietaryPrefs={[]}
              externalFilter="Daily Deals"
              onQuickView={setQuickViewProduct}
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
            />
          </div>
        ) : currentPage === 'new-arrivals' ? (
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-10">
            <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-6 bg-[#0F172A] text-white p-6 md:p-10 rounded-3xl border border-[#1E3A8A]">
              <div>
                <h2
                  className={`text-3xl sm:text-4xl md:text-5xl font-black text-white leading-tight mb-3 text-center md:text-left ${
                    language === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {language === 'en' ? 'Brand New ' : ''}
                  <span className="text-[#38BDF8] italic">{t('new_arrivals')}</span>
                </h2>
                <p
                  className={`text-slate-300 text-sm sm:text-base font-medium text-center md:text-left max-w-lg ${
                    language === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {language === 'en'
                    ? 'Freshly unboxed computer hardware, high-speed Wi-Fi 6 networking, and precision gaming gear.'
                    : 'নতুন যুক্ত হওয়া কম্পিউটার হার্ডওয়্যার, হাই-স্পিড রাউটার এবং গেমিং এক্সেসরিজ।'}
                </p>
              </div>
              <div className="w-20 h-20 md:w-28 md:h-28 bg-[#1E3A8A]/60 border border-[#38BDF8]/30 rounded-full flex items-center justify-center shrink-0">
                <Sparkles size={36} className="text-[#38BDF8]" />
              </div>
            </div>
            <Products
              searchQuery={searchQuery}
              selectedCategory="All"
              selectedBrand="All"
              priceRange={[0, 200000]}
              dietaryPrefs={[]}
              externalFilter="New Arrivals"
              onQuickView={setQuickViewProduct}
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
            />
          </div>
        ) : currentPage === 'flash-sale' ? (
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-10">
            <div className="flex flex-col md:flex-row items-center justify-between mb-8 gap-6 bg-gradient-to-r from-[#0F172A] to-[#1E3A8A] text-white p-6 md:p-10 rounded-3xl border border-[#38BDF8]/30">
              <div>
                <h2
                  className={`text-3xl sm:text-4xl md:text-5xl font-black text-white leading-tight mb-3 text-center md:text-left ${
                    language === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {language === 'en' ? 'Limited ' : ''}
                  <span className="text-[#38BDF8] italic">{t('flash_sale')}</span>
                </h2>
                <p
                  className={`text-slate-300 text-sm sm:text-base font-medium text-center md:text-left max-w-lg ${
                    language === 'bn' ? 'font-bn' : ''
                  }`}
                >
                  {language === 'en'
                    ? 'Huge discounts on selected tech gear for a limited time! Grab your favorites before stocks clear.'
                    : 'সীমিত সময়ের জন্য নির্বাচিত টেক গ্যাজেটে বিশাল ছাড়! স্টক শেষ হওয়ার আগেই অর্ডার করুন।'}
                </p>
              </div>
              <div className="w-20 h-20 md:w-28 md:h-28 bg-[#2563EB]/30 border border-[#38BDF8]/40 rounded-full flex items-center justify-center shrink-0">
                <Zap size={36} className="text-[#38BDF8]" />
              </div>
            </div>
            <Products
              searchQuery={searchQuery}
              selectedCategory="All"
              selectedBrand="All"
              priceRange={[0, 200000]}
              dietaryPrefs={[]}
              externalFilter="Flash Sale"
              onQuickView={setQuickViewProduct}
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
            />
          </div>
        ) : currentPage === 'category-view' ? (
          <div className="max-w-7xl mx-auto px-4 md:px-8 py-8">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between mb-6 gap-4 border-b border-slate-200 pb-6">
              <div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setCurrentPage('home')}
                  leftIcon={<ArrowLeft size={15} />}
                  className="mb-2 -ml-2 text-[#2563EB]"
                >
                  {t('back_to_home')}
                </Button>
                <h2 className="text-2xl md:text-4xl font-extrabold text-[#0F172A] leading-tight flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>{language === 'en' ? 'Category:' : 'ক্যাটাগরি:'}</span>
                  <span className="text-[#2563EB]">{displayCategoryName}</span>
                  {selectedSubcategory !== 'All' && (
                    <span className="text-base sm:text-xl font-bold text-slate-500">
                      / {selectedSubcategory}
                    </span>
                  )}
                  {selectedBrand !== 'All' && (
                    <span className="inline-flex items-center gap-1.5 text-sm sm:text-base font-bold text-[#0F172A] bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg">
                      <span>{selectedBrand}</span>
                      <button
                        type="button"
                        onClick={() => setSelectedBrand('All')}
                        aria-label={language === 'en' ? 'Clear brand filter' : 'ব্র্যান্ড ফিল্টার সরান'}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </span>
                  )}
                </h2>
              </div>
              <div className="flex items-center gap-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setFilterOpen(true)}
                  leftIcon={<SlidersHorizontal size={14} className="text-[#2563EB]" />}
                  className="lg:hidden"
                >
                  {language === 'en' ? 'Filters' : 'ফিল্টার'}
                </Button>
                <div className="text-slate-500 text-xs sm:text-sm font-medium tabular-nums">
                  {productCount} {language === 'en' ? 'products found' : 'টি পণ্য পাওয়া গেছে'}
                </div>
              </div>
            </div>

            {/* Horizontal Category Selector */}
            <div className="mb-4 -mx-4 px-4 sm:mx-0 sm:px-0">
              <div className="flex overflow-x-auto hide-scrollbar gap-2 pb-2">
                <Button
                  variant={selectedCategory === 'All' ? 'primary' : 'outline'}
                  size="sm"
                  onClick={() => handleCategorySelect('All')}
                >
                  {t('all')}
                </Button>
                {effectiveCategories.map((cat: any, index: number) => (
                  <Button
                    key={cat.id || `app-cat-${index}`}
                    variant={selectedCategory === cat.name ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => handleCategorySelect(cat.name)}
                  >
                    {language === 'en' ? cat.name : cat.name_bn || cat.name}
                  </Button>
                ))}
              </div>
            </div>

            {/* Subcategory Chips */}
            {activeCategoryObj?.subcategories && activeCategoryObj.subcategories.length > 0 && (
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedSubcategory('All');
                    setSelectedBrand('All');
                  }}
                  className={`h-8 px-3.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                    selectedSubcategory === 'All'
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#2563EB]'
                  }`}
                >
                  {language === 'en' ? 'All Subcategories' : 'সব সাব-ক্যাটাগরি'}
                </button>
                {activeCategoryObj.subcategories.map((sub: string) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => {
                      setSelectedSubcategory(sub);
                      setSelectedBrand('All');
                    }}
                    className={`h-8 px-3.5 rounded-full text-xs font-bold border transition-colors cursor-pointer ${
                      selectedSubcategory.toLowerCase() === sub.toLowerCase()
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#2563EB]'
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}

            {/* Subcategory Associated Brand Chips */}
            {selectedSubcategory !== 'All' && activeSubcategoryBrands.length > 0 && (
              <div className="mb-6 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
                  {language === 'en' ? 'Brands:' : 'ব্র্যান্ড:'}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedBrand('All')}
                  className={`h-7 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    selectedBrand === 'All'
                      ? 'bg-[#0F172A] text-white border-[#0F172A]'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-[#2563EB]'
                  }`}
                >
                  {t('all')}
                </button>
                {activeSubcategoryBrands.map((brand: any) => (
                  <button
                    key={brand.id || brand.name}
                    type="button"
                    onClick={() => setSelectedBrand(brand.name)}
                    className={`h-7 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      selectedBrand.toLowerCase() === brand.name.toLowerCase()
                        ? 'bg-[#2563EB] text-white border-[#2563EB]'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-[#2563EB]'
                    }`}
                  >
                    {language === 'en' ? brand.name : brand.name_bn || brand.name}
                  </button>
                ))}
              </div>
            )}
            {!(selectedSubcategory !== 'All' && activeSubcategoryBrands.length > 0) && <div className="mb-6" />}

            <div className="flex flex-col lg:flex-row gap-8">
              <div className="hidden lg:block shrink-0">
                <Suspense fallback={null}>
                  <FilterSidebar
                    categories={effectiveCategories}
                    selectedCategory={selectedCategory}
                    selectedSubcategory={selectedSubcategory}
                    onCategoryChange={handleCategorySelect}
                    onSubcategoryChange={setSelectedSubcategory}
                    selectedBrand={selectedBrand}
                    onBrandChange={setSelectedBrand}
                    priceRange={priceRange}
                    onPriceChange={setPriceRange}
                    dietaryPrefs={dietaryPrefs}
                    onDietaryChange={setDietaryPrefs}
                  />
                </Suspense>
              </div>

              <div className="flex-1 min-w-0">
                <Products
                  hasSidebar
                  searchQuery={searchQuery}
                  selectedCategory={selectedCategory}
                  selectedSubcategory={selectedSubcategory}
                  selectedBrand={selectedBrand}
                  priceRange={priceRange}
                  dietaryPrefs={dietaryPrefs}
                  externalFilter={externalFilter}
                  onQuickView={setQuickViewProduct}
                  onProductClick={navigateToProduct}
                  onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
                  onCountUpdate={(count) => setProductCount(count)}
                />
              </div>
            </div>
          </div>
        ) : currentPage === 'all-products' ? (
          <Suspense fallback={<PageFallback />}>
            <AllProducts
              searchQuery={searchQuery}
              onQuickView={setQuickViewProduct}
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
              onBack={() => setCurrentPage('home')}
            />
          </Suspense>
        ) : currentPage === 'all-categories' ? (
          <Suspense fallback={<PageFallback />}>
            <AllCategories
              onCategoryClick={(cat) => handleCategorySelect(cat)}
              onBack={() => setCurrentPage('home')}
            />
          </Suspense>
        ) : currentPage === 'about-us' ? (
          <Suspense fallback={<PageFallback />}>
            <AboutUsPage
              onBack={() => setCurrentPage('home')}
              onExploreProducts={() => {
                setCurrentPage('all-products');
                window.scrollTo(0, 0);
              }}
            />
          </Suspense>
        ) : currentPage === 'contact-us' ? (
          <Suspense fallback={<PageFallback />}>
            <ContactUsPage onBack={() => setCurrentPage('home')} />
          </Suspense>
        ) : currentPage === 'checkout' ? (
          <Suspense fallback={<PageFallback />}>
            <Checkout
              onBack={() => setCurrentPage('home')}
              onSuccess={handleOrderSuccess}
              directCheckoutItem={checkoutItem}
            />
          </Suspense>
        ) : currentPage === 'order-confirmation' ? (
          <Suspense fallback={<PageFallback />}>
            <OrderConfirmation
              orderId={lastOrderId || ''}
              orderDetails={lastOrderDetails}
              onClose={() => setCurrentPage('home')}
              onTrack={() => setCurrentPage('orders')}
            />
          </Suspense>
        ) : currentPage === 'profile' ? (
          <Suspense fallback={<PageFallback />}>
            <ProfilePage isAdmin={isAdmin} onAdminClick={() => setShowAdmin(true)} />
          </Suspense>
        ) : currentPage === 'product-details' ? (
          effectiveSelectedProduct ? (
            <Suspense fallback={<PageFallback />}>
              <ProductDetails
                product={effectiveSelectedProduct}
                onBack={() => setCurrentPage('home')}
                onBuyNow={(qty) => navigateToCheckout({ ...effectiveSelectedProduct, quantity: qty })}
                onDirectBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
                onQuickView={setQuickViewProduct}
                onProductSelect={navigateToProduct}
                onCategoryClick={handleCategorySelect}
              />
            </Suspense>
          ) : (
            <div className="max-w-xl mx-auto px-4 py-16">
              <EmptyState
                icon={<PackageOpen size={28} />}
                title={language === 'en' ? 'Product unavailable' : 'পণ্যটি পাওয়া যায়নি'}
                description={
                  language === 'en'
                    ? 'Please select a product from the catalog to inspect details.'
                    : 'বিস্তারিত দেখতে ক্যাটালগ থেকে একটি পণ্য নির্বাচন করুন।'
                }
                secondaryActionLabel={t('back_to_home')}
                onSecondaryAction={() => setCurrentPage('home')}
                actionLabel={language === 'en' ? 'Browse All Products' : 'সব পণ্য দেখুন'}
                onAction={() => setCurrentPage('all-products')}
              />
            </div>
          )
        ) : currentPage === 'orders' ? (
          <Suspense fallback={<PageFallback />}>
            <Orders
              onBrowseProducts={() => {
                setCurrentPage('all-products');
                window.scrollTo(0, 0);
              }}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<PageFallback />}>
            <AllProducts
              searchQuery={searchQuery}
              onQuickView={setQuickViewProduct}
              onProductClick={navigateToProduct}
              onBuyNow={(prod) => navigateToCheckout({ ...prod, quantity: 1 })}
              onBack={() => setCurrentPage('home')}
            />
          </Suspense>
        )}
      </main>

      <BottomNav
        activeTab={currentPage}
        onTabChange={(tab) => {
          if (tab === 'categories') {
            setSelectedCategory('All');
            setSelectedSubcategory('All');
            setCurrentPage('category-view');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else if (tab === 'orders') requireAuth(() => setCurrentPage('orders'));
          else if (tab === 'home') resetToHome();
          else if (tab === 'profile') requireAuth(() => setCurrentPage('profile'));
        }}
      />

      <Footer
        onCategoryClick={handleCategorySelect}
        onHomeClick={() => {
          resetToHome();
          window.scrollTo(0, 0);
        }}
        onPageSelect={(page) => {
          setCurrentPage(page);
          window.scrollTo(0, 0);
        }}
        onAdminClick={() => setShowAdmin(true)}
      />
      {isHomepage && <WhatsAppButton />}
      {siteConfig?.openingNotice?.enabled && (
        <Suspense fallback={null}>
          <AppOpeningNotice />
        </Suspense>
      )}
    </div>
  );
}

function MobileNavLink({ label, icon, onClick }: { label: string; icon?: React.ReactNode; onClick: () => void }) {
  const { language } = useLanguage();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[48px] text-base font-bold text-slate-800 hover:text-[#2563EB] hover:bg-slate-50 active:bg-slate-100 rounded-xl transition-all text-left px-3.5 flex items-center gap-3.5 cursor-pointer ${
        language === 'bn' ? 'font-bn text-lg' : ''
      }`}
    >
      {icon && <span className="text-[#2563EB] shrink-0">{icon}</span>}
      <span>{label}</span>
    </button>
  );
}
