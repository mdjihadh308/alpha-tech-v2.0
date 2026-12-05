import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Search,
  Heart,
  ShoppingCart,
  User,
  ChevronDown,
  Shield,
  UserCircle,
  ReceiptText,
  LogOut,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useShop } from '@/context/ShopContext';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useLogo, BrandLogoMark } from '@/context/LogoContext';
import { useStoreData } from '@/context/StoreDataContext';
import { Product } from '@/types';
import SafeImage from '@/components/common/SafeImage';
import { IconButton } from '@/components/ui/Button';

interface HeaderProps {
  onCartToggle: () => void;
  onWishlistToggle: () => void;
  onMenuToggle: () => void;
  onSearch: (query: string) => void;
  onHomeClick: () => void;
  onOrdersClick: () => void;
  onProfileClick: () => void;
  isAdmin?: boolean;
  onAdminClick?: () => void;
}

export default function Header({
  onCartToggle,
  onWishlistToggle,
  onMenuToggle,
  onSearch,
  onHomeClick,
  onOrdersClick,
  onProfileClick,
  isAdmin,
  onAdminClick,
}: HeaderProps) {
  const { backendUser, logout: authLogout, requireAuth } = useAuth();
  const { language, t } = useLanguage();
  const { brandName } = useLogo();
  const { cartCount, cartTotal, wishlist } = useShop();
  const { products } = useStoreData();

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const searchDebounceRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        window.clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setAvatarError(false);
  }, [backendUser?.avatarUrl]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktopSearch = searchRef.current?.contains(target);
      const inMobileSearch = mobileSearchRef.current?.contains(target);
      if (!inDesktopSearch && !inMobileSearch) {
        setShowSuggestions(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowUserMenu(false);
      }
    };
    const handleKeyDownEvent = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSuggestions(false);
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDownEvent);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDownEvent);
    };
  }, []);

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    onSearch(searchQuery);
    setShowSuggestions(false);
    setTimeout(() => {
      const productsSection = document.getElementById('featured-products') || document.getElementById('products');
      if (productsSection) {
        productsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSearchSubmit();
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }

    if (val.trim().length > 0) {
      searchDebounceRef.current = window.setTimeout(() => {
        onSearch(val);
        searchDebounceRef.current = null;
      }, 180);
      const q = val.toLowerCase();
      const results = products
        .filter((p) => (
          p.name.toLowerCase().includes(q) ||
          (p.name_bn && p.name_bn.toLowerCase().includes(q)) ||
          (p.sku && p.sku.toLowerCase().includes(q)) ||
          p.category.toLowerCase().includes(q) ||
          (p.subcategory && p.subcategory.toLowerCase().includes(q)) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          (p.tags && p.tags.some((tag) => tag.toLowerCase().includes(q))) ||
          (p.description && p.description.toLowerCase().includes(q))
        ))
        .slice(0, 6);
      setSuggestions(results);
      setShowSuggestions(true);
    } else {
      onSearch('');
      setSuggestions([]);
      setShowSuggestions(false);
    }
  };

  const handleSuggestionClick = (title: string) => {
    if (searchDebounceRef.current) {
      window.clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setSearchQuery(title);
    onSearch(title);
    setShowSuggestions(false);
    setTimeout(() => {
      const productsSection = document.getElementById('featured-products') || document.getElementById('products');
      if (productsSection) {
        productsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 100);
  };

  const logout = () => {
    authLogout();
    setShowUserMenu(false);
  };

  return (
    <header className="w-full bg-white border-b border-slate-200/80 py-2 md:py-0 md:h-[72px] px-2.5 sm:px-6 lg:px-8 sticky top-0 z-40 shadow-2xs flex flex-col justify-center">
      <div className="max-w-7xl w-full mx-auto flex items-center justify-between gap-1.5 sm:gap-4 lg:gap-8">
        {/* Mobile menu toggle & Brand Logo */}
        <div className="flex items-center gap-1 sm:gap-3 min-w-0 flex-1 sm:flex-initial">
          <IconButton
            variant="ghost"
            size="md"
            onClick={onMenuToggle}
            className="md:hidden text-[#0F172A] hover:text-[#2563EB] hover:bg-slate-100"
            aria-label="Toggle navigation menu"
          >
            <Menu size={20} />
          </IconButton>

          <button
            type="button"
            onClick={onHomeClick}
            className="flex items-center gap-2 sm:gap-3 text-left group transition-transform active:scale-[0.98] min-w-0 cursor-pointer rounded-xl py-1 pr-1"
          >
            <BrandLogoMark
              variant="responsive"
              containerClassName="h-8 sm:h-11 min-w-8 sm:min-w-11 max-w-[104px] sm:max-w-[152px] rounded-lg sm:rounded-xl bg-white border border-slate-200/80 p-0.5 sm:p-1 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform shrink-0 overflow-hidden"
              fallbackClassName="w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-gradient-to-tr from-[#1E3A8A] via-[#2563EB] to-[#38BDF8] flex items-center justify-center text-white shadow-sm shadow-[#2563EB]/25 group-hover:scale-105 transition-transform shrink-0"
              fallbackIcon="devices"
              fallbackIconSize={22}
            />
            <div className="flex flex-col min-w-0 overflow-hidden leading-tight">
              <span className="font-display font-extrabold text-[15px] sm:text-2xl tracking-tight text-[#1E3A8A] leading-none truncate">
                {language === 'en' ? brandName : (brandName === 'Alpha Tech' ? 'আলফা টেক' : brandName)}
              </span>
            </div>
          </button>
        </div>

        {/* Center Search Bar */}
        <div ref={searchRef} className="flex-1 max-w-2xl hidden md:block relative">
          <form
            onSubmit={handleSearchSubmit}
            className="relative flex items-center h-11 border border-slate-200 rounded-full pl-5 pr-1 focus-within:border-[#2563EB] focus-within:ring-3 focus-within:ring-[#2563EB]/15 transition-all shadow-2xs bg-slate-50/70 focus-within:bg-white"
          >
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setShowSuggestions(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                language === 'en'
                  ? 'Search for laptops, components, accessories...'
                  : 'ল্যাপটপ, কম্পোনেন্ট, এক্সেসরিজ খুঁজুন...'
              }
              className="w-full bg-transparent text-sm text-[#0F172A] placeholder-slate-400 focus:outline-none pr-3"
            />
            <IconButton
              type="submit"
              variant="primary"
              size="sm"
              pill
              aria-label="Search"
            >
              <Search size={16} strokeWidth={2.2} />
            </IconButton>
          </form>

          <AnimatePresence>
            {showSuggestions && suggestions.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                className="absolute top-[calc(100%+8px)] left-0 right-0 bg-white rounded-2xl shadow-xl border border-slate-200/80 overflow-hidden z-50 divide-y divide-slate-100"
              >
                {suggestions.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    onClick={() => handleSuggestionClick(item.name)}
                    className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] flex items-center gap-3 transition-colors group cursor-pointer"
                  >
                    <SafeImage
                      src={item.image}
                      alt={item.name}
                      width={40}
                      height={40}
                      targetWidth={80}
                      className="w-10 h-10 object-contain rounded-lg bg-[#F8FAFC] p-1 border border-slate-100 shrink-0"
                      fallbackClassName="w-10 h-10 rounded-lg border border-slate-100 shrink-0"
                      fallbackIconSize={16}
                    />
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-semibold text-[#0F172A] truncate group-hover:text-[#2563EB] transition-colors">
                        {item.name}
                      </h4>
                      <p className="text-xs text-slate-400 font-medium">{item.category}</p>
                    </div>
                    <span className="text-xs font-bold text-[#2563EB] tabular-nums shrink-0">
                      ৳{Number(item.price || 0).toLocaleString()}
                    </span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right: Wishlist, Cart & Account */}
        <div className="flex items-center gap-1 sm:gap-3 lg:gap-4 shrink-0">
          {/* Wishlist */}
          <button
            type="button"
            onClick={onWishlistToggle}
            className="inline-flex items-center justify-center gap-1.5 text-[#0F172A] hover:text-[#2563EB] hover:bg-slate-50 transition-colors relative min-w-[42px] min-h-[42px] sm:h-11 sm:px-3 rounded-xl cursor-pointer shrink-0"
            title="Wishlist"
            aria-label="Open Wishlist"
          >
            <div className="relative flex items-center justify-center">
              <Heart className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
              {wishlist.length > 0 && (
                <span className="absolute -top-1.5 -right-2 bg-red-600 text-white text-[9px] font-bold min-w-[17px] h-[17px] px-1 rounded-full flex items-center justify-center tabular-nums">
                  {wishlist.length > 99 ? '99+' : wishlist.length}
                </span>
              )}
            </div>
            <span className="font-semibold text-sm hidden lg:inline">{t('wishlist')}</span>
          </button>

          {/* Cart */}
          <button
            type="button"
            onClick={onCartToggle}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2.5 text-[#0F172A] hover:text-[#2563EB] bg-slate-50 hover:bg-blue-50/70 transition-all duration-150 relative min-w-[42px] min-h-[42px] sm:h-11 px-2.5 sm:px-3.5 rounded-xl border border-slate-200/80 hover:border-[#2563EB]/50 cursor-pointer shadow-2xs active:scale-[0.98] shrink-0"
            title="Cart"
            aria-label="Open Shopping Cart"
          >
            <div className="relative flex items-center justify-center">
              <ShoppingCart className="w-5 h-5 text-[#0F172A]" strokeWidth={2} aria-hidden="true" />
              {cartCount > 0 && (
                <span className="absolute -top-2 -right-2 bg-[#2563EB] text-white text-[10px] font-black min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center shadow-xs tabular-nums">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </div>
            <div className="hidden sm:flex flex-col text-left leading-none">
              <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">{t('cart')}</span>
              <span className="font-extrabold text-xs text-[#0F172A] mt-0.5 tabular-nums">
                {cartTotal > 0 ? `৳${cartTotal.toLocaleString()}` : '৳0'}
              </span>
            </div>
          </button>

          {/* My Account */}
          <div ref={userMenuRef} className="relative shrink-0">
            {backendUser ? (
              <button
                type="button"
                aria-expanded={showUserMenu}
                aria-haspopup="menu"
                onClick={() => setShowUserMenu(!showUserMenu)}
                className="inline-flex items-center gap-1 sm:gap-2 cursor-pointer text-[#0F172A] hover:text-[#2563EB] hover:bg-slate-50 transition-colors min-h-[42px] sm:h-11 px-1.5 sm:px-2.5 rounded-xl shrink-0"
              >
                {backendUser.avatarUrl && !avatarError ? (
                  <img
                    src={backendUser.avatarUrl}
                    alt={backendUser.name || 'User'}
                    width={32}
                    height={32}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-slate-200 object-cover shrink-0"
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarError(true)}
                  />
                ) : (
                  <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center text-[#2563EB] font-bold text-xs sm:text-sm shrink-0">
                    {backendUser.name ? (
                      backendUser.name.charAt(0).toUpperCase()
                    ) : (
                      <User className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                    )}
                  </div>
                )}
                <span className="font-bold text-sm hidden md:inline max-w-[100px] truncate">
                  {backendUser.name?.split(' ')[0] || t('your_account')}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline shrink-0" strokeWidth={2.2} aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => requireAuth(() => {})}
                className="inline-flex items-center gap-1 sm:gap-2 cursor-pointer text-[#0F172A] hover:text-[#2563EB] hover:bg-slate-50 transition-colors min-h-[42px] sm:h-11 px-1.5 sm:px-2.5 rounded-xl shrink-0"
                aria-label="Login or Account"
              >
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border border-slate-200 bg-slate-50 flex items-center justify-center text-slate-600 shrink-0">
                  <User className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </div>
                <span className="font-bold text-sm hidden md:inline">{t('login')}</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline shrink-0" strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}

            {/* Dropdown Menu */}
            <AnimatePresence>
              {showUserMenu && backendUser && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl shadow-xl border border-slate-200/80 py-1.5 z-50 divide-y divide-slate-100"
                >
                  <div className="px-4 py-2.5">
                    <p className="text-xs font-bold text-[#0F172A] truncate">{backendUser.name || 'Customer'}</p>
                    <p className="text-[11px] text-slate-400 truncate">{backendUser.email}</p>
                  </div>
                  <div className="py-1">
                    {isAdmin && onAdminClick && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setShowUserMenu(false);
                          onAdminClick();
                        }}
                        className="w-full text-left px-4 py-2.5 text-xs font-bold text-[#2563EB] bg-blue-50/70 hover:bg-blue-100/70 flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Shield size={15} className="shrink-0" />
                        <span>
                          {backendUser?.roles?.some((r) => r === 'admin' || r === 'super_admin')
                            ? t('admin_panel')
                            : language === 'en'
                              ? 'Staff Panel'
                              : 'স্টাফ প্যানেল'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowUserMenu(false);
                        onProfileClick();
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <UserCircle size={15} className="text-slate-400 shrink-0" />
                      <span>{t('profile')}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setShowUserMenu(false);
                        onOrdersClick();
                      }}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <ReceiptText size={15} className="text-slate-400 shrink-0" />
                      <span>{t('my_orders')}</span>
                    </button>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={logout}
                      className="w-full text-left px-4 py-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <LogOut size={15} className="shrink-0" />
                      <span>{t('logout')}</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* Mobile search bar */}
      <div ref={mobileSearchRef} className="mt-2 md:hidden relative">
        <form
          onSubmit={handleSearchSubmit}
          className="relative flex items-center h-10 border border-slate-200 rounded-full pl-3.5 pr-1 bg-slate-50 focus-within:bg-white focus-within:border-[#2563EB] focus-within:ring-2 focus-within:ring-[#2563EB]/15 transition-all"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0) setShowSuggestions(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={language === 'en' ? 'Search laptops, components, gadgets...' : 'পণ্য, কম্পোনেন্ট বা গ্যাজেট খুঁজুন...'}
            className="w-full bg-transparent text-xs text-[#0F172A] placeholder-slate-400 focus:outline-none pr-2"
          />
          <button
            type="submit"
            className="w-8 h-8 rounded-full bg-[#2563EB] hover:bg-[#1E3A8A] text-white flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
            aria-label="Search"
          >
            <Search size={14} strokeWidth={2.2} />
          </button>
        </form>

        <AnimatePresence>
          {showSuggestions && suggestions.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              className="absolute top-[calc(100%+6px)] left-0 right-0 bg-white rounded-2xl shadow-xl border border-slate-200/80 overflow-hidden z-50 divide-y divide-slate-100"
            >
              {suggestions.map((item) => (
                <button
                  type="button"
                  key={`mob-${item.id}`}
                  onClick={() => handleSuggestionClick(item.name)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#F8FAFC] flex items-center gap-3 transition-colors group cursor-pointer"
                >
                  <SafeImage
                    src={item.image}
                    alt={item.name}
                    width={36}
                    height={36}
                    targetWidth={80}
                    className="w-9 h-9 object-contain rounded-lg bg-[#F8FAFC] p-1 border border-slate-100 shrink-0"
                    fallbackClassName="w-9 h-9 rounded-lg border border-slate-100 shrink-0"
                    fallbackIconSize={16}
                  />
                  <div className="flex-1 min-w-0">
                    <h4 className="text-xs font-semibold text-[#0F172A] truncate group-hover:text-[#2563EB] transition-colors">
                      {item.name}
                    </h4>
                    <p className="text-[11px] text-slate-400 font-medium">{item.category}</p>
                  </div>
                  <span className="text-xs font-bold text-[#2563EB] shrink-0 tabular-nums">
                    ৳{Number(item.price || 0).toLocaleString()}
                  </span>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </header>
  );
}
