import React, { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Tag,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useStoreData } from '@/context/StoreDataContext';
import { DynamicLucideIcon } from '@/lib/lucideIconMap';
import {
  Category,
  CategoryNavConfig,
  NavMenuItem,
  Product,
  SubcategoryBrandItem,
  SubcategoryItem,
} from '@/types';

interface NavbarProps {
  onHomeClick: () => void;
  onOrdersClick: () => void;
  onFilterSelect: (filter: string) => void;
  activeFilter: string;
  selectedCategory?: string;
  onCategoryClick?: (categoryName: string, subcategoryName?: string, brandName?: string) => void;
  onProductClick?: (product: Product) => void;
  onPageSelect?: (page: 'home' | 'all-products') => void;
}

function getCategorySubcategories(cat: Category): SubcategoryItem[] {
  if (cat.subcategoryItems && cat.subcategoryItems.length > 0) {
    return cat.subcategoryItems
      .filter((s) => s.enabled !== false)
      .sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99) || a.name.localeCompare(b.name));
  }
  return (cat.subcategories || []).map((name, idx) => ({
    id: `${cat.id}-sub-${idx}`,
    category_id: cat.id,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    order: idx + 1,
    enabled: true,
    brands: [],
  }));
}

function getSubcategoryBrands(
  sub?: SubcategoryItem | null,
  activeProducts?: Product[]
): SubcategoryBrandItem[] {
  if (!sub) return [];
  const configured = (sub.brands || [])
    .filter((b) => b.enabled !== false)
    .sort(
      (a, b) =>
        Number(a.order ?? 99) - Number(b.order ?? 99) ||
        a.name.localeCompare(b.name)
    );

  if (configured.length > 0) {
    return configured;
  }

  // Fallback to active products matching this subcategory if configured join table has no rows
  if (activeProducts && activeProducts.length > 0) {
    const subLower = sub.name.toLowerCase();
    const productBrands = Array.from(
      new Set(
        activeProducts
          .filter(
            (p) =>
              p.enabled !== false &&
              p.subcategory?.toLowerCase() === subLower &&
              Boolean(p.brand && p.brand.trim())
          )
          .map((p) => p.brand.trim())
      )
    ).sort((a, b) => a.localeCompare(b));

    if (productBrands.length > 0) {
      return productBrands.map((name, idx) => ({
        id: `brd-${sub.id}-${idx}`,
        slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
        name,
        order: idx + 1,
        enabled: true,
      }));
    }
  }

  return [];
}

type TopNavEntry =
  | {
      kind: 'link';
      id: string;
      label: string;
      label_bn: string;
      action: NavMenuItem['action'];
      icon?: string;
      order: number;
    }
  | {
      kind: 'category';
      id: string;
      catKey: string;
      category: Category;
      label: string;
      label_bn: string;
      icon?: string;
      order: number;
    };

export default function Navbar({
  onHomeClick,
  onOrdersClick: _onOrdersClick,
  onFilterSelect,
  activeFilter,
  selectedCategory,
  onCategoryClick,
  onProductClick: _onProductClick,
  onPageSelect,
}: NavbarProps) {
  const { language } = useLanguage();
  const {
    categories,
    products,
    siteConfig,
  } = useStoreData();

  // Desktop active dropdown state for visible categories
  const [openCatKey, setOpenCatKey] = useState<string | null>(null);
  const [openSubKey, setOpenSubKey] = useState<string | null>(null);
  const [mobileExpandedSubKey, setMobileExpandedSubKey] = useState<string | null>(null);

  // Overflow dropdown state
  const [isOverflowOpen, setIsOverflowOpen] = useState(false);
  const [overflowOpenCatKey, setOverflowOpenCatKey] = useState<string | null>(null);
  const [overflowOpenSubKey, setOverflowOpenSubKey] = useState<string | null>(null);
  const [overflowMobileExpandedCatKey, setOverflowMobileExpandedCatKey] = useState<string | null>(null);
  const [overflowMobileExpandedSubKey, setOverflowMobileExpandedSubKey] = useState<string | null>(null);

  const [isDesktop, setIsDesktop] = useState(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 768;
  });

  const navWrapperRef = useRef<HTMLElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hiddenRowRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number | null>(null);

  const categorySettings: Record<string, CategoryNavConfig> = useMemo(
    () => siteConfig.navigation?.categorySettings || {},
    [siteConfig.navigation?.categorySettings]
  );

  const getCatNavConfig = useCallback(
    (cat: Category): CategoryNavConfig => {
      return categorySettings[cat.id] || (cat.slug ? categorySettings[cat.slug] : undefined) || {};
    },
    [categorySettings]
  );

  // All active categories from MySQL
  const activeCategories = useMemo(
    () =>
      [...categories]
        .filter((cat) => cat.enabled !== false && Boolean(cat.name))
        .sort(
          (a, b) =>
            Number(a.order ?? 99) - Number(b.order ?? 99) ||
            a.name.localeCompare(b.name)
        ),
    [categories]
  );

  // Categories configured to appear directly on the horizontal navigation bar
  const navbarCategories = useMemo(
    () => activeCategories.filter((cat) => getCatNavConfig(cat).showInNav !== false),
    [activeCategories, getCatNavConfig]
  );

  const navEntries = useMemo<TopNavEntry[]>(() => {
    const configuredItems = siteConfig.navigation?.items || [];
    const homeCfg = configuredItems.find((i) => i.action === 'home');
    const shopCfg = configuredItems.find((i) => i.action === 'all-products');

    const entries: TopNavEntry[] = [];

    if (!homeCfg || homeCfg.enabled !== false) {
      entries.push({
        kind: 'link',
        id: homeCfg?.id || 'nav-home',
        label: homeCfg?.label || 'Home',
        label_bn: homeCfg?.label_bn || 'হোম',
        action: 'home',
        icon: homeCfg?.icon,
        order: 1,
      });
    }

    if (!shopCfg || shopCfg.enabled !== false) {
      entries.push({
        kind: 'link',
        id: shopCfg?.id || 'nav-shop',
        label: shopCfg?.label || 'Shop',
        label_bn: shopCfg?.label_bn || 'শপ',
        action: 'all-products',
        icon: shopCfg?.icon,
        order: 2,
      });
    }

    navbarCategories.forEach((cat, idx) => {
      const cfg = getCatNavConfig(cat);
      const catKey = cat.id || cat.name;
      entries.push({
        kind: 'category',
        id: `nav-cat-${catKey}`,
        catKey,
        category: cat,
        label: cat.name,
        label_bn: cat.name_bn || cat.name,
        icon: cfg.icon,
        order: 10 + idx,
      });
    });

    // Custom secondary links (excluding all-categories and categories-dropdown)
    const extraLinks = configuredItems.filter((item) => {
      const act = item.action as string;
      return (
        item.enabled !== false &&
        act !== 'home' &&
        act !== 'all-products' &&
        act !== 'about-us' &&
        act !== 'contact-us' &&
        act !== 'all-categories' &&
        act !== 'categories-dropdown'
      );
    });

    extraLinks
      .sort((a, b) => Number(a.order ?? 99) - Number(b.order ?? 99))
      .forEach((item, idx) => {
        entries.push({
          kind: 'link',
          id: item.id,
          label: item.label,
          label_bn: item.label_bn || item.label,
          action: item.action,
          icon: item.icon,
          order: 1000 + idx,
        });
      });

    return entries;
  }, [siteConfig.navigation?.items, navbarCategories, getCatNavConfig]);

  // Responsive Category Overflow Calculation
  const [visibleCount, setVisibleCount] = useState<number>(navEntries.length);

  const updateOverflow = useCallback(() => {
    if (!containerRef.current || !hiddenRowRef.current) return;
    const containerWidth = containerRef.current.clientWidth;
    if (containerWidth <= 0) return;

    const hiddenChildren = Array.from(hiddenRowRef.current.children) as HTMLElement[];
    if (hiddenChildren.length <= 1) return;

    // The last child in hiddenRowRef is the arrow button
    const arrowEl = hiddenChildren[hiddenChildren.length - 1];
    const arrowWidth = arrowEl ? arrowEl.offsetWidth + 8 : 48; // arrow width + gap margin
    const itemEls = hiddenChildren.slice(0, hiddenChildren.length - 1);

    const gap = 4; // gap-1 in Tailwind is 4px
    let totalAll = 0;
    const itemWidths: number[] = [];

    for (let i = 0; i < itemEls.length; i++) {
      const w = itemEls[i].offsetWidth;
      itemWidths.push(w);
      totalAll += w + (i > 0 ? gap : 0);
    }

    // If all items fit within the container, no overflow arrow needed
    if (totalAll <= containerWidth) {
      setVisibleCount(itemEls.length);
      return;
    }

    // Find how many items fit while reserving room for the right-arrow button (→)
    let accumulated = 0;
    let count = 0;

    for (let i = 0; i < itemEls.length; i++) {
      const w = itemWidths[i];
      const neededWithArrow = accumulated + w + (count > 0 ? gap : 0) + gap + arrowWidth;
      if (neededWithArrow <= containerWidth) {
        accumulated += w + (count > 0 ? gap : 0);
        count++;
      } else {
        break;
      }
    }

    // Keep at least 1 item visible
    setVisibleCount(Math.max(1, count));
  }, []);

  useLayoutEffect(() => {
    updateOverflow();
  }, [updateOverflow, navEntries]);

  useEffect(() => {
    updateOverflow();
    if (!containerRef.current) return;
    const ro = new ResizeObserver(() => {
      updateOverflow();
    });
    ro.observe(containerRef.current);
    window.addEventListener('resize', updateOverflow);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateOverflow);
    };
  }, [updateOverflow]);

  const visibleEntries = useMemo(() => {
    return navEntries.slice(0, visibleCount);
  }, [navEntries, visibleCount]);

  const hiddenEntries = useMemo(() => {
    return navEntries.slice(visibleCount);
  }, [navEntries, visibleCount]);

  const hasOverflow = hiddenEntries.length > 0;

  // Timers management for rock-solid hover transitions without accidental closures
  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    cancelCloseTimer();
    // 200ms delay: prevents premature closing while moving cursor across gaps or boundaries
    closeTimerRef.current = window.setTimeout(() => {
      setOpenCatKey(null);
      setOpenSubKey(null);
      setIsOverflowOpen(false);
      setOverflowOpenCatKey(null);
      setOverflowOpenSubKey(null);
      closeTimerRef.current = null;
    }, 200);
  }, [cancelCloseTimer]);

  const closeAllDropdowns = useCallback(() => {
    cancelCloseTimer();
    setOpenCatKey(null);
    setOpenSubKey(null);
    setMobileExpandedSubKey(null);
    setIsOverflowOpen(false);
    setOverflowOpenCatKey(null);
    setOverflowOpenSubKey(null);
    setOverflowMobileExpandedCatKey(null);
    setOverflowMobileExpandedSubKey(null);
  }, [cancelCloseTimer]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      setIsDesktop(window.innerWidth >= 768);
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Close dropdowns on outside click or escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (navWrapperRef.current && !navWrapperRef.current.contains(target)) {
        closeAllDropdowns();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeAllDropdowns();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeAllDropdowns]);

  // Desktop hover triggers for visible categories
  const handleCategoryMouseEnter = (catKey: string) => {
    if (!isDesktop) return;
    cancelCloseTimer();
    setIsOverflowOpen(false);
    setOverflowOpenCatKey(null);
    setOverflowOpenSubKey(null);
    setOpenCatKey(catKey);
    setOpenSubKey((prev) => (openCatKey === catKey ? prev : null));
  };

  const handleSubMouseEnter = (subKey: string) => {
    if (!isDesktop) return;
    cancelCloseTimer();
    setOpenSubKey(subKey);
  };

  // Hover triggers for the overflow arrow button and hidden categories
  const handleArrowMouseEnter = () => {
    if (!isDesktop) return;
    cancelCloseTimer();
    setOpenCatKey(null);
    setOpenSubKey(null);
    setIsOverflowOpen(true);
  };

  const handleArrowClick = () => {
    setIsOverflowOpen((prev) => !prev);
    setOpenCatKey(null);
    setOpenSubKey(null);
  };

  const handleOverflowCatMouseEnter = (catKey: string) => {
    if (!isDesktop) return;
    cancelCloseTimer();
    setOverflowOpenCatKey(catKey);
    setOverflowOpenSubKey(null);
  };

  const handleOverflowSubMouseEnter = (subKey: string) => {
    if (!isDesktop) return;
    cancelCloseTimer();
    setOverflowOpenSubKey(subKey);
  };

  // Click / Selection Handlers
  const handleCategoryClick = (cat: Category) => {
    const catKey = cat.id || cat.name;
    const subcategories = getCategorySubcategories(cat);

    if (isDesktop) {
      // On desktop, clicking the main category navigates directly to its product listing
      closeAllDropdowns();
      onCategoryClick?.(cat.name, 'All', 'All');
      return;
    }

    // On mobile / touch screens:
    if (subcategories.length === 0) {
      closeAllDropdowns();
      onCategoryClick?.(cat.name, 'All', 'All');
      return;
    }

    if (openCatKey === catKey) {
      setOpenCatKey(null);
      setOpenSubKey(null);
      setMobileExpandedSubKey(null);
    } else {
      setOpenCatKey(catKey);
      setOpenSubKey(null);
      setMobileExpandedSubKey(null);
    }
  };

  const handleSubcategoryClick = (cat: Category, sub: SubcategoryItem) => {
    closeAllDropdowns();
    onCategoryClick?.(cat.name, sub.name, 'All');
  };

  const handleBrandClick = (cat: Category, sub: SubcategoryItem, brand: SubcategoryBrandItem) => {
    closeAllDropdowns();
    onCategoryClick?.(cat.name, sub.name, brand.name);
  };

  const handleLinkClick = (action: NavMenuItem['action']) => {
    closeAllDropdowns();
    switch (action) {
      case 'home':
        onHomeClick();
        break;
      case 'all-products':
        if (onPageSelect) {
          onPageSelect('all-products');
        } else {
          onHomeClick();
          setTimeout(() => {
            document.getElementById('featured-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 100);
        }
        break;
      case 'daily-deals':
        onFilterSelect('Daily Deals');
        break;
      case 'new-arrivals':
        onFilterSelect('New Arrivals');
        break;
      case 'flash-sale':
        onFilterSelect('Flash Sale');
        break;
      case 'scroll-brands':
        onHomeClick();
        setTimeout(() => document.getElementById('brands')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120);
        break;
      default:
        onHomeClick();
    }
  };

  const isLinkActive = (action: NavMenuItem['action']) => {
    if (openCatKey || isOverflowOpen) return false;
    if (action === 'home') return activeFilter === 'All' || activeFilter === 'home';
    if (action === 'all-products') return activeFilter === 'all-products';
    if (action === 'flash-sale') return activeFilter === 'Flash Sale' || activeFilter === 'flash-sale';
    if (action === 'daily-deals') return activeFilter === 'Daily Deals' || activeFilter === 'daily-deals';
    if (action === 'new-arrivals') return activeFilter === 'New Arrivals' || activeFilter === 'new-arrivals';
    return activeFilter === action;
  };

  const isCategoryActive = (cat: Category) => {
    const catKey = cat.id || cat.name;
    if (openCatKey === catKey || overflowOpenCatKey === catKey) return true;
    if (selectedCategory && selectedCategory !== 'All') {
      return selectedCategory.toLowerCase() === cat.name.toLowerCase();
    }
    return false;
  };

  return (
    <nav
      ref={navWrapperRef}
      aria-label={language === 'en' ? 'Primary navigation' : 'মূল নেভিগেশন'}
      onMouseEnter={isDesktop ? cancelCloseTimer : undefined}
      onMouseLeave={isDesktop ? scheduleClose : undefined}
      className="w-full bg-white text-[#0F172A] border-b border-slate-200 z-30 relative md:sticky md:top-[72px]"
    >
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
        <div
          ref={containerRef}
          className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto md:overflow-visible hide-scrollbar relative"
        >
          {/* Visible Navigation Entries (fit within navbar width) */}
          {visibleEntries.map((entry, entryIdx) => {
            if (entry.kind === 'link') {
              const active = isLinkActive(entry.action);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => {
                    if (isDesktop && (openCatKey || isOverflowOpen)) {
                      scheduleClose();
                    }
                  }}
                  onClick={() => handleLinkClick(entry.action)}
                  className={`inline-flex items-center gap-1.5 h-11 px-3 text-[13px] border-b-2 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                    active
                      ? 'text-[#2563EB] border-[#2563EB] font-semibold'
                      : 'text-[#0F172A] border-transparent font-medium hover:text-[#2563EB] hover:border-[#2563EB]'
                  }`}
                >
                  {entry.icon && (
                    <DynamicLucideIcon name={entry.icon} size={14} strokeWidth={2} className="shrink-0" />
                  )}
                  <span>{language === 'en' ? entry.label : entry.label_bn}</span>
                </button>
              );
            }

            const { category, catKey } = entry;
            const subcategories = getCategorySubcategories(category);
            const hasSubcategories = subcategories.length > 0;
            const isOpen = openCatKey === catKey;
            const active = isCategoryActive(category);

            // Determine if dropdown should align right to prevent overflow off the screen
            const isRightAligned = entryIdx > visibleEntries.length - 3;

            return (
              <div
                key={entry.id}
                className="relative shrink-0"
                onMouseEnter={() => {
                  if (hasSubcategories) {
                    handleCategoryMouseEnter(catKey);
                  }
                }}
              >
                {/* Main Category Header Button */}
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup={hasSubcategories ? 'menu' : undefined}
                  onClick={() => handleCategoryClick(category)}
                  className={`inline-flex items-center gap-1.5 h-11 px-3 text-[13px] border-b-2 whitespace-nowrap cursor-pointer transition-colors ${
                    active || isOpen
                      ? 'text-[#2563EB] border-[#2563EB] font-semibold'
                      : 'text-[#0F172A] border-transparent font-medium hover:text-[#2563EB] hover:border-[#2563EB]'
                  }`}
                >
                  {entry.icon && (
                    <DynamicLucideIcon name={entry.icon} size={14} strokeWidth={2} className="shrink-0" />
                  )}
                  <span>{language === 'en' ? entry.label : entry.label_bn}</span>
                  {hasSubcategories && (
                    <ChevronDown
                      size={12}
                      strokeWidth={2}
                      className={`shrink-0 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#2563EB]' : 'text-slate-400'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                </button>

                {/* DESKTOP: Classic Nested Star Tech Dropdown Structure */}
                {isDesktop && hasSubcategories && isOpen && (
                  <div
                    onMouseEnter={cancelCloseTimer}
                    className={`absolute top-full mt-0 ${
                      isRightAligned ? 'right-0' : 'left-0'
                    } w-60 min-w-[220px] bg-white border border-slate-200 border-t-2 border-t-[#2563EB] rounded-b-sm shadow-xl z-50 py-1.5`}
                  >
                    {/* Top hover bridge: fills any potential gap between nav button and dropdown */}
                    <div className="absolute -top-3 left-0 right-0 h-3 pointer-events-auto bg-transparent" />

                    <ul className="divide-y divide-slate-100">
                      {subcategories.map((sub) => {
                        const subKey = sub.id || sub.name;
                        const subBrands = getSubcategoryBrands(sub, products);
                        const hasBrands = subBrands.length > 0;
                        const isSubHovered = openSubKey === subKey;

                        return (
                          <li
                            key={subKey}
                            className="relative group/sub"
                            onMouseEnter={() => handleSubMouseEnter(subKey)}
                          >
                            <button
                              type="button"
                              onClick={() => handleSubcategoryClick(category, sub)}
                              className={`w-full text-left px-4 py-2 text-[13px] font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                isSubHovered
                                  ? 'bg-slate-50 text-[#2563EB] font-semibold'
                                  : 'text-slate-700 hover:bg-slate-50 hover:text-[#2563EB]'
                              }`}
                            >
                              <span className="truncate">
                                {language === 'en' ? sub.name : sub.name_bn || sub.name}
                              </span>
                              {hasBrands && (
                                <ChevronRight
                                  size={13}
                                  strokeWidth={2}
                                  className={`shrink-0 transition-colors ${
                                    isSubHovered ? 'text-[#2563EB]' : 'text-slate-400'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                            </button>

                            {/* Second-Level Dropdown: Brands beside the Subcategory */}
                            {hasBrands && isSubHovered && (
                              <div
                                onMouseEnter={cancelCloseTimer}
                                className={`absolute top-0 ${
                                  isRightAligned ? 'right-full mr-0.5' : 'left-full ml-0.5'
                                } w-52 min-w-[190px] bg-white border border-slate-200 shadow-xl rounded-sm z-[60] py-1`}
                              >
                                {/* Diagonal hover bridge between subcategory row and brands menu */}
                                <div
                                  className={`absolute top-0 bottom-0 w-4 pointer-events-auto bg-transparent ${
                                    isRightAligned ? '-right-4' : '-left-4'
                                  }`}
                                />
                                <ul>
                                  {subBrands.map((brand) => (
                                    <li key={brand.id || brand.slug || brand.name}>
                                      <button
                                        type="button"
                                        onClick={() => handleBrandClick(category, sub, brand)}
                                        className="w-full text-left px-4 py-1.5 text-[12.5px] font-medium text-slate-600 hover:text-[#2563EB] hover:bg-slate-50 transition-colors border-b border-slate-50 last:border-b-0 truncate cursor-pointer block"
                                      >
                                        {language === 'en' ? brand.name : brand.name_bn || brand.name}
                                      </button>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}

          {/* OVERFLOW RIGHT-ARROW BUTTON (→) FOR REMAINING HIDDEN CATEGORIES */}
          {hasOverflow && (
            <div
              className="relative shrink-0 ml-auto"
              onMouseEnter={handleArrowMouseEnter}
            >
              <button
                type="button"
                aria-label={language === 'en' ? 'More categories' : 'আরও ক্যাটাগরি'}
                aria-expanded={isOverflowOpen}
                onClick={handleArrowClick}
                className={`inline-flex items-center justify-center gap-1 h-11 px-3 text-[13px] border-b-2 whitespace-nowrap cursor-pointer shrink-0 transition-colors ${
                  isOverflowOpen
                    ? 'text-[#2563EB] border-[#2563EB] bg-slate-50/70 font-bold'
                    : 'text-[#0F172A] border-transparent font-medium hover:text-[#2563EB] hover:border-[#2563EB]'
                }`}
              >
                <ArrowRight size={16} strokeWidth={2.4} className="shrink-0" />
              </button>

              {/* OVERFLOW DROPDOWN CONTAINING ALL REMAINING CATEGORIES IN ORIGINAL ORDER */}
              {isOverflowOpen && (
                <div
                  onMouseEnter={cancelCloseTimer}
                  className="absolute top-full right-0 mt-0 w-64 min-w-[240px] bg-white border border-slate-200 border-t-2 border-t-[#2563EB] rounded-b-sm shadow-xl z-50 py-1.5"
                >
                  {/* Top hover bridge */}
                  <div className="absolute -top-3 left-0 right-0 h-3 pointer-events-auto bg-transparent" />

                  <ul className="divide-y divide-slate-100">
                    {hiddenEntries.map((entry) => {
                      if (entry.kind === 'link') {
                        return (
                          <li key={entry.id}>
                            <button
                              type="button"
                              onClick={() => handleLinkClick(entry.action)}
                              className="w-full text-left px-4 py-2 text-[13px] font-medium text-slate-700 hover:text-[#2563EB] hover:bg-slate-50 flex items-center gap-2 cursor-pointer transition-colors"
                            >
                              {entry.icon && (
                                <DynamicLucideIcon name={entry.icon} size={14} className="text-slate-500 shrink-0" />
                              )}
                              <span>{language === 'en' ? entry.label : entry.label_bn}</span>
                            </button>
                          </li>
                        );
                      }

                      const { category, catKey } = entry;
                      const subcategories = getCategorySubcategories(category);
                      const hasSubcategories = subcategories.length > 0;
                      const isCatHovered = overflowOpenCatKey === catKey;
                      const isCatActive = isCategoryActive(category);
                      const isCatMobileExpanded = overflowMobileExpandedCatKey === catKey;

                      return (
                        <li
                          key={entry.id}
                          className="relative group/overflow-item"
                          onMouseEnter={() => handleOverflowCatMouseEnter(catKey)}
                        >
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => {
                                if (isDesktop) {
                                  closeAllDropdowns();
                                  onCategoryClick?.(category.name, 'All', 'All');
                                } else {
                                  if (hasSubcategories) {
                                    setOverflowMobileExpandedCatKey((prev) =>
                                      prev === catKey ? null : catKey
                                    );
                                  } else {
                                    closeAllDropdowns();
                                    onCategoryClick?.(category.name, 'All', 'All');
                                  }
                                }
                              }}
                              className={`w-full text-left px-4 py-2 text-[13px] font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                isCatHovered || isCatActive
                                  ? 'bg-slate-50 text-[#2563EB] font-semibold'
                                  : 'text-slate-700 hover:bg-slate-50 hover:text-[#2563EB]'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {entry.icon && (
                                  <DynamicLucideIcon
                                    name={entry.icon}
                                    size={14}
                                    className={`shrink-0 ${isCatHovered || isCatActive ? 'text-[#2563EB]' : 'text-slate-500'}`}
                                  />
                                )}
                                <span className="truncate">{language === 'en' ? entry.label : entry.label_bn}</span>
                              </span>
                              {hasSubcategories && (
                                <ChevronLeft
                                  size={13}
                                  strokeWidth={2}
                                  className={`shrink-0 transition-colors ${
                                    isCatHovered ? 'text-[#2563EB]' : 'text-slate-400'
                                  }`}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                          </div>

                          {/* DESKTOP: Subcategories Flyout to the LEFT */}
                          {isDesktop && hasSubcategories && isCatHovered && (
                            <div
                              onMouseEnter={cancelCloseTimer}
                              className="absolute top-0 right-full mr-0.5 w-60 min-w-[220px] bg-white border border-slate-200 shadow-xl rounded-sm z-[60] py-1.5"
                            >
                              {/* Side hover bridge */}
                              <div className="absolute top-0 bottom-0 w-4 -right-4 pointer-events-auto bg-transparent" />

                              <ul className="divide-y divide-slate-100">
                                {subcategories.map((sub) => {
                                  const subKey = sub.id || sub.name;
                                  const subBrands = getSubcategoryBrands(sub, products);
                                  const hasBrands = subBrands.length > 0;
                                  const isSubHovered = overflowOpenSubKey === subKey;

                                  return (
                                    <li
                                      key={subKey}
                                      className="relative group/overflow-sub"
                                      onMouseEnter={() => handleOverflowSubMouseEnter(subKey)}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleSubcategoryClick(category, sub)}
                                        className={`w-full text-left px-4 py-2 text-[13px] font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                          isSubHovered
                                            ? 'bg-slate-50 text-[#2563EB] font-semibold'
                                            : 'text-slate-700 hover:bg-slate-50 hover:text-[#2563EB]'
                                        }`}
                                      >
                                        <span className="truncate">
                                          {language === 'en' ? sub.name : sub.name_bn || sub.name}
                                        </span>
                                        {hasBrands && (
                                          <ChevronLeft
                                            size={13}
                                            strokeWidth={2}
                                            className={`shrink-0 transition-colors ${
                                              isSubHovered ? 'text-[#2563EB]' : 'text-slate-400'
                                            }`}
                                            aria-hidden="true"
                                          />
                                        )}
                                      </button>

                                      {/* Brands flyout to the LEFT */}
                                      {hasBrands && isSubHovered && (
                                        <div
                                          onMouseEnter={cancelCloseTimer}
                                          className="absolute top-0 right-full mr-0.5 w-52 min-w-[190px] bg-white border border-slate-200 shadow-xl rounded-sm z-[70] py-1"
                                        >
                                          {/* Side hover bridge */}
                                          <div className="absolute top-0 bottom-0 w-4 -right-4 pointer-events-auto bg-transparent" />
                                          <ul>
                                            {subBrands.map((brand) => (
                                              <li key={brand.id || brand.slug || brand.name}>
                                                <button
                                                  type="button"
                                                  onClick={() => handleBrandClick(category, sub, brand)}
                                                  className="w-full text-left px-4 py-1.5 text-[12.5px] font-medium text-slate-600 hover:text-[#2563EB] hover:bg-slate-50 transition-colors border-b border-slate-50 last:border-b-0 truncate cursor-pointer block"
                                                >
                                                  {language === 'en' ? brand.name : brand.name_bn || brand.name}
                                                </button>
                                              </li>
                                            ))}
                                          </ul>
                                        </div>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          )}

                          {/* MOBILE: Inline Accordion within Overflow Dropdown */}
                          {!isDesktop && hasSubcategories && isCatMobileExpanded && (
                            <div className="bg-slate-50/80 px-3 py-2 border-t border-slate-100">
                              <ul className="space-y-1">
                                {subcategories.map((sub) => {
                                  const subKey = sub.id || sub.name;
                                  const subBrands = getSubcategoryBrands(sub, products);
                                  const hasBrands = subBrands.length > 0;
                                  const isBrandsExpanded = overflowMobileExpandedSubKey === subKey;

                                  return (
                                    <li key={subKey}>
                                      <div className="flex items-center justify-between">
                                        <button
                                          type="button"
                                          onClick={() => handleSubcategoryClick(category, sub)}
                                          className="text-left py-1 text-xs font-semibold text-slate-700 hover:text-[#2563EB] flex-1 truncate cursor-pointer"
                                        >
                                          {language === 'en' ? sub.name : sub.name_bn || sub.name}
                                        </button>
                                        {hasBrands && (
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setOverflowMobileExpandedSubKey((prev) =>
                                                prev === subKey ? null : subKey
                                              );
                                            }}
                                            className="p-1 text-slate-400 hover:text-[#2563EB] cursor-pointer"
                                          >
                                            <ChevronDown
                                              size={13}
                                              className={`transition-transform duration-150 ${
                                                isBrandsExpanded ? 'rotate-180 text-[#2563EB]' : ''
                                              }`}
                                            />
                                          </button>
                                        )}
                                      </div>
                                      {hasBrands && isBrandsExpanded && (
                                        <ul className="pl-2.5 py-1 space-y-1">
                                          {subBrands.map((brand) => (
                                            <li key={brand.id || brand.slug || brand.name}>
                                              <button
                                                type="button"
                                                onClick={() => handleBrandClick(category, sub, brand)}
                                                className="w-full text-left py-0.5 text-[11.5px] text-slate-600 hover:text-[#2563EB] truncate cursor-pointer block"
                                              >
                                                {language === 'en' ? brand.name : brand.name_bn || brand.name}
                                              </button>
                                            </li>
                                          ))}
                                        </ul>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* HIDDEN OFFSCREEN MEASUREMENT ROW (Measures exact item widths and arrow width for dynamic overflow calculation) */}
      <div
        ref={hiddenRowRef}
        aria-hidden="true"
        className="absolute top-0 left-0 -z-50 pointer-events-none opacity-0 invisible flex items-center gap-1 select-none whitespace-nowrap"
      >
        {navEntries.map((entry) => (
          <div
            key={`measure-${entry.id}`}
            className="inline-flex items-center gap-1.5 h-11 px-3 text-[13px] border-b-2 font-semibold shrink-0"
          >
            {entry.icon && (
              <DynamicLucideIcon name={entry.icon} size={14} strokeWidth={2} className="shrink-0" />
            )}
            <span>{language === 'en' ? entry.label : entry.label_bn}</span>
            {entry.kind === 'category' && getCategorySubcategories(entry.category).length > 0 && (
              <ChevronDown size={12} strokeWidth={2} className="shrink-0" />
            )}
          </div>
        ))}
        {/* Measure arrow button width */}
        <div className="inline-flex items-center justify-center h-11 px-3 border-b-2 shrink-0">
          <ArrowRight size={16} strokeWidth={2.4} />
        </div>
      </div>

      {/* MOBILE / TABLET: Tap-To-Expand Nested Dropdown Attached Below Navbar */}
      {!isDesktop && openCatKey && (
        <div className="border-t border-slate-200 bg-white shadow-lg px-4 py-3 max-h-[70vh] overflow-y-auto">
          {(() => {
            const currentCat = navbarCategories.find(
              (c) => (c.id || c.name) === openCatKey
            );
            if (!currentCat) return null;
            const subcategories = getCategorySubcategories(currentCat);

            return (
              <div className="space-y-2">
                {/* Mobile Category Header */}
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-800 truncate">
                    {language === 'en' ? currentCat.name : currentCat.name_bn || currentCat.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      closeAllDropdowns();
                      onCategoryClick?.(currentCat.name, 'All', 'All');
                    }}
                    className="text-xs font-semibold text-[#2563EB] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <span>{language === 'en' ? 'View All' : 'সব দেখুন'}</span>
                    <ArrowRight size={12} />
                  </button>
                </div>

                {/* Subcategories List */}
                {subcategories.length > 0 ? (
                  <ul className="divide-y divide-slate-100">
                    {subcategories.map((sub) => {
                      const subKey = sub.id || sub.name;
                      const subBrands = getSubcategoryBrands(sub, products);
                      const hasBrands = subBrands.length > 0;
                      const isBrandsExpanded = mobileExpandedSubKey === subKey;

                      return (
                        <li key={subKey} className="py-1">
                          <div className="flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleSubcategoryClick(currentCat, sub)}
                              className="text-left py-2 text-[13px] font-medium text-slate-700 hover:text-[#2563EB] flex-1 truncate cursor-pointer"
                            >
                              {language === 'en' ? sub.name : sub.name_bn || sub.name}
                            </button>
                            {hasBrands && (
                              <button
                                type="button"
                                aria-label={`Toggle ${sub.name} brands`}
                                aria-expanded={isBrandsExpanded}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setMobileExpandedSubKey((prev) => (prev === subKey ? null : subKey));
                                }}
                                className="p-2 text-slate-400 hover:text-[#2563EB] cursor-pointer"
                              >
                                <ChevronDown
                                  size={15}
                                  className={`transition-transform duration-150 ${
                                    isBrandsExpanded ? 'rotate-180 text-[#2563EB]' : ''
                                  }`}
                                />
                              </button>
                            )}
                          </div>

                          {/* Mobile Inline Brands Accordion */}
                          {hasBrands && isBrandsExpanded && (
                            <ul className="pl-3 pr-1 py-1 space-y-1 bg-slate-50 rounded-sm mb-1">
                              {subBrands.map((brand) => (
                                <li key={brand.id || brand.slug || brand.name}>
                                  <button
                                    type="button"
                                    onClick={() => handleBrandClick(currentCat, sub, brand)}
                                    className="w-full text-left py-1 text-xs text-slate-600 hover:text-[#2563EB] hover:underline truncate cursor-pointer block"
                                  >
                                    {language === 'en' ? brand.name : brand.name_bn || brand.name}
                                  </button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="py-3 text-center text-xs text-slate-500">
                    <Tag size={16} className="mx-auto mb-1 text-slate-400" />
                    <span>
                      {language === 'en'
                        ? 'No subcategories available'
                        : 'কোনো সাব-ক্যাটাগরি নেই'}
                    </span>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </nav>
  );
}
