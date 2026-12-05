import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShoppingCart,
  Heart,
  Share2,
  ShieldCheck,
  Truck,
  Star,
  ChevronRight,
  Minus,
  Plus,
  ZoomIn,
  ZoomOut,
  CheckCircle2,
  AlertCircle,
  Maximize2,
  X,
  ArrowLeft,
  BadgeCheck,
  Zap,
  Cpu,
  RefreshCw,
  Loader2
} from 'lucide-react';
import SafeImage from '@/components/common/SafeImage';
import ProductCard from '@/components/common/ProductCard';
import { Product } from '@/types';
import { useShop } from '@/context/ShopContext';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/context/ToastContext';
import { useStoreData } from '@/context/StoreDataContext';
import { useAuth } from '@/context/AuthContext';
import { apiFetch, fetchProductDetail } from '@/lib/apiClient';
import { buildResponsiveSrcSet, optimizeImageUrl } from '@/lib/imageUtils';
import { formatCurrency, getCompareAtProductPrice, getEffectiveProductPrice } from '@/utils/currency';
import { Button, IconButton, FormInput, FormTextarea, Modal, buttonClasses } from '@/components/ui';

interface ProductDetailsProps {
  product: Product;
  onBack: () => void;
  onBuyNow?: (quantity: number) => void;
  onDirectBuyNow?: (product: Product) => void;
  onQuickView?: (product: Product) => void;
  onProductSelect?: (product: Product) => void;
  onCategoryClick?: (categoryName: string) => void;
}

interface ReviewItem {
  id: string;
  author: string;
  rating: number;
  date: string;
  title: string;
  comment: string;
  verified: boolean;
}

function getWarrantyText(category: string, language: 'en' | 'bn'): string {
  const cat = (category || '').toLowerCase();
  if (cat.includes('storage') || cat.includes('component')) {
    return language === 'bn' ? '৩ বছরের অফিসিয়াল ব্র্যান্ড ওয়ারেন্টি' : '3 Years Official Brand Warranty';
  }
  if (cat.includes('router') || cat.includes('network') || cat.includes('cctv')) {
    return language === 'bn' ? '১ থেকে ২ বছরের অফিসিয়াল ওয়ারেন্টি' : '1–2 Years Official Distributor Warranty';
  }
  return language === 'bn' ? '১ বছরের অফিসিয়াল রিপ্লেসমেন্ট ওয়ারেন্টি' : '1 Year Official Replacement Warranty';
}

function mergeProductDetail(base: Product, detail: Product | null): Product {
  if (!detail || detail.id !== base.id) return base;
  return {
    ...base,
    ...detail,
    id: base.id,
    price: typeof detail.price === 'number' && !Number.isNaN(detail.price) ? detail.price : base.price,
    discount_price: detail.discount_price !== undefined ? detail.discount_price : base.discount_price,
    originalPrice: detail.originalPrice !== undefined ? detail.originalPrice : base.originalPrice,
    stock: typeof detail.stock === 'number' && !Number.isNaN(detail.stock) ? detail.stock : base.stock,
    brand: detail.brand || base.brand,
    sku: detail.sku || base.sku,
    image: detail.image || base.image,
    images: detail.images && detail.images.length > 0 ? detail.images : base.images,
    specs: detail.specs && detail.specs.length > 0 ? detail.specs : base.specs,
    description: detail.description || base.description,
    description_bn: detail.description_bn || base.description_bn,
  };
}

export default function ProductDetails({
  product: initialProduct,
  onBack,
  onBuyNow,
  onDirectBuyNow,
  onQuickView,
  onProductSelect,
  onCategoryClick
}: ProductDetailsProps) {
  const {
    addToCart,
    toggleWishlist,
    wishlist,
  } = useShop();
  const { language, t } = useLanguage();
  const { showToast } = useToast();
  const { products: catalogProducts, siteConfig } = useStoreData();
  const { backendUser, requireAuth } = useAuth();

  const [quantity, setQuantity] = useState(1);
  const [isZoomed, setIsZoomed] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [activeImage, setActiveImage] = useState(initialProduct.image);
  const [mainImgFailed, setMainImgFailed] = useState(false);
  const [activeTab, setActiveTab] = useState<'specifications' | 'description' | 'reviews'>('specifications');
  const [showStickyBar, setShowStickyBar] = useState(false);

  // Full product detail enrichment (when navigated from lightweight summary list)
  const [enrichedProduct, setEnrichedProduct] = useState<Product | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Reviews state (loaded strictly from /api/reviews/:productId)
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');

  const imgRef = useRef<HTMLImageElement>(null);
  const heroSectionRef = useRef<HTMLDivElement>(null);

  const product = useMemo(
    () => mergeProductDetail(initialProduct, enrichedProduct),
    [initialProduct, enrichedProduct]
  );

  useEffect(() => {
    if (!product) return;
    const prodName = language === 'en' ? product.name : product.name_bn || product.name;
    const rawDesc = product.short_description || product.description || `Buy ${prodName} with official warranty and secure delivery from Alpha Tech.`;
    const cleanDesc = rawDesc.replace(/<[^>]*>?/gm, '').trim().slice(0, 155);
    const pageTitle = `${prodName} – ${siteConfig.siteName || 'Alpha Tech'}`;
    const pageUrl = typeof window !== 'undefined' ? window.location.href : '';
    const imageUrl = product.image || '';
    const effectivePrice = getEffectiveProductPrice(product);

    const prevTitle = document.title;
    document.title = pageTitle;

    let metaDescEl = document.querySelector('meta[name="description"]');
    if (!metaDescEl) {
      metaDescEl = document.createElement('meta');
      metaDescEl.setAttribute('name', 'description');
      document.head.appendChild(metaDescEl);
    }
    const prevDesc = metaDescEl.getAttribute('content') || '';
    metaDescEl.setAttribute('content', cleanDesc);

    const ogTags = [
      { property: 'og:type', content: 'product' },
      { property: 'og:title', content: pageTitle },
      { property: 'og:description', content: cleanDesc },
      { property: 'og:url', content: pageUrl },
      { property: 'og:image', content: imageUrl },
      { property: 'og:site_name', content: siteConfig.siteName || 'Alpha Tech' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'twitter:title', content: pageTitle },
      { name: 'twitter:description', content: cleanDesc },
      { name: 'twitter:image', content: imageUrl },
    ];

    const createdElements: HTMLElement[] = [];
    ogTags.forEach((tag) => {
      const attrKey = 'property' in tag ? 'property' : 'name';
      const attrVal = 'property' in tag ? tag.property : tag.name;
      let el = document.querySelector(`meta[${attrKey}="${attrVal}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrKey, attrVal);
        document.head.appendChild(el);
        createdElements.push(el as HTMLElement);
      }
      el.setAttribute('content', tag.content);
    });

    let jsonLdScript = document.querySelector('script#product-json-ld');
    if (!jsonLdScript) {
      jsonLdScript = document.createElement('script');
      jsonLdScript.id = 'product-json-ld';
      jsonLdScript.setAttribute('type', 'application/ld+json');
      document.head.appendChild(jsonLdScript);
    }
    const productSchema = {
      '@context': 'https://schema.org/',
      '@type': 'Product',
      name: prodName,
      image: imageUrl ? [imageUrl] : [],
      description: cleanDesc,
      sku: product.sku || undefined,
      brand: {
        '@type': 'Brand',
        name: product.brand || siteConfig.siteName || 'Alpha Tech',
      },
      offers: {
        '@type': 'Offer',
        url: pageUrl,
        priceCurrency: 'BDT',
        price: effectivePrice,
        availability:
          product.status === 'Out of Stock' ||
          product.inStock === false ||
          product.in_stock === false ||
          (typeof product.stock === 'number' && product.stock <= 0)
            ? 'https://schema.org/OutOfStock'
            : 'https://schema.org/InStock',
      },
    };
    jsonLdScript.textContent = JSON.stringify(productSchema);

    return () => {
      document.title = prevTitle;
      if (metaDescEl) metaDescEl.setAttribute('content', prevDesc);
      createdElements.forEach((el) => el.remove());
      const ld = document.querySelector('script#product-json-ld');
      if (ld) ld.remove();
    };
  }, [product, language, siteConfig?.siteName]);

  const loadFullDetails = useCallback(
    async (force = false) => {
      setDetailLoading(true);
      setDetailError(null);
      try {
        const full = await fetchProductDetail(initialProduct.id, { force });
        setEnrichedProduct(full);
        if (!initialProduct.image && full.image) {
          setActiveImage(full.image);
        }
      } catch (err: any) {
        setDetailError(
          err?.message || (language === 'bn' ? 'বিস্তারিত তথ্য লোড করা যায়নি।' : 'Failed to load full specifications and description.')
        );
      } finally {
        setDetailLoading(false);
      }
    },
    [initialProduct.id, initialProduct.image, language]
  );

  const isWishlisted = wishlist.some((item) => item.id === product.id);
  const inStock =
    product.status !== 'Out of Stock' &&
    product.inStock !== false &&
    product.in_stock !== false &&
    (typeof product.available_qty !== 'number' || product.available_qty > 0) &&
    (typeof product.stock !== 'number' || product.stock > 0);

  const mapReviewRow = (row: any): ReviewItem => {
    const rawDate = row.created_at || row.date;
    let formattedDate = 'Recently';
    if (rawDate) {
      const parsed = new Date(rawDate);
      formattedDate = !isNaN(parsed.getTime())
        ? parsed.toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          })
        : String(rawDate);
    }
    return {
      id: String(row.id),
      author: String(row.author_name || row.author || 'Customer'),
      rating: Math.min(5, Math.max(1, Number(row.rating || 5))),
      date: formattedDate,
      title: String(row.title || (language === 'bn' ? 'ক্রেতার রিভিউ' : 'Customer Review')),
      comment: String(row.comment || ''),
      verified: Boolean(row.verified_purchase ?? row.verified ?? false),
    };
  };

  // Reset per-product local state, enrich summary record, and load reviews from backend when product changes
  useEffect(() => {
    let active = true;
    setActiveImage(initialProduct.image);
    setMainImgFailed(false);
    setIsZoomed(false);
    setQuantity(1);
    setActiveTab('specifications');
    setShowReviewForm(false);
    setReviewsLoading(true);
    setEnrichedProduct(null);
    setDetailError(null);

    const needsDetail =
      !initialProduct.description ||
      !initialProduct.specs ||
      initialProduct.specs.length === 0 ||
      (initialProduct.images?.length || 0) <= 1;

    if (needsDetail) {
      setDetailLoading(true);
      fetchProductDetail(initialProduct.id)
        .then((full) => {
          if (!active) return;
          setEnrichedProduct(full);
          if (!initialProduct.image && full.image) {
            setActiveImage(full.image);
          }
        })
        .catch((err: any) => {
          if (active) {
            setDetailError(
              err?.message || (language === 'bn' ? 'বিস্তারিত তথ্য লোড করা যায়নি।' : 'Failed to load full specifications and description.')
            );
          }
        })
        .finally(() => {
          if (active) setDetailLoading(false);
        });
    } else {
      setDetailLoading(false);
    }

    apiFetch(`/api/reviews/${encodeURIComponent(initialProduct.id)}`)
      .then((res) => {
        if (!active) return;
        if (res?.success && Array.isArray(res.data)) {
          setReviews(res.data.map(mapReviewRow));
        } else {
          setReviews([]);
        }
      })
      .catch(() => {
        if (active) setReviews([]);
      })
      .finally(() => {
        if (active) setReviewsLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProduct.id, initialProduct.image]);

  // Show sticky purchase controls when scrolling past the hero purchase card
  useEffect(() => {
    const onScroll = () => {
      if (!heroSectionRef.current) {
        setShowStickyBar(window.scrollY > 460);
        return;
      }
      const rect = heroSectionRef.current.getBoundingClientRect();
      setShowStickyBar(rect.bottom < 100);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, [product.id]);

  // Close lightbox on Escape key
  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  const galleryImages = useMemo(() => {
    const raw = [product.image, ...(product.images || [])].filter(Boolean);
    return Array.from(new Set(raw));
  }, [product.image, product.images]);

  const effectivePrice = useMemo(
    () => getEffectiveProductPrice(product),
    [product.price, product.discount_price]
  );

  const regularPrice = useMemo(
    () => getCompareAtProductPrice(product),
    [product.price, product.discount_price, product.originalPrice]
  );

  const discountPercent = useMemo(() => {
    if (regularPrice > effectivePrice && regularPrice > 0) {
      return Math.round(((regularPrice - effectivePrice) / regularPrice) * 100);
    }
    return 0;
  }, [regularPrice, effectivePrice]);

  const savingsAmount = regularPrice > effectivePrice ? regularPrice - effectivePrice : 0;

  const warrantyLabel = language === 'bn'
    ? (product.warranty_bn || product.warranty || getWarrantyText(product.category, 'bn'))
    : (product.warranty || getWarrantyText(product.category, 'en'));

  const keyFeatures = useMemo(() => {
    if (product.specs && product.specs.length > 0) {
      return product.specs.slice(0, 6).map((s) => `${s.label}: ${s.value}`);
    }
    const shortStr = language === 'bn' && product.short_description_bn
      ? product.short_description_bn
      : (product.short_description || '');
    const parts = shortStr
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.slice(0, 6);
    const fallback: string[] = [];
    if (product.brand) fallback.push(`Brand: ${product.brand}`);
    if (product.subcategory || product.category) fallback.push(`Category: ${product.subcategory || product.category}`);
    if (product.sku) fallback.push(`Model / SKU: ${product.sku}`);
    fallback.push(warrantyLabel);
    return fallback;
  }, [product, language, warrantyLabel]);

  const specSections = useMemo(() => {
    const basicRows = [
      { label: language === 'bn' ? 'ব্র্যান্ড' : 'Brand', value: product.brand || `${siteConfig.siteName || 'Alpha Tech'} Verified` },
      { label: language === 'bn' ? 'মডেল / SKU' : 'Model / SKU', value: product.sku || product.id.toUpperCase(), mono: true },
      { label: language === 'bn' ? 'ক্যাটাগরি' : 'Category', value: language === 'bn' && product.category_bn ? product.category_bn : product.category },
      ...(product.subcategory ? [{ label: language === 'bn' ? 'সাব-ক্যাটাগরি' : 'Subcategory', value: product.subcategory }] : []),
      ...(product.barcode ? [{ label: language === 'bn' ? 'বারকোড / EAN' : 'Barcode / EAN', value: product.barcode, mono: true }] : [])
    ];

    const featureRows = (product.specs && product.specs.length > 0)
      ? product.specs.map((s) => ({ label: s.label, value: s.value }))
      : keyFeatures.map((feat, idx) => {
          const colonSplit = feat.split(':');
          if (colonSplit.length === 2) {
            return { label: colonSplit[0].trim(), value: colonSplit[1].trim() };
          }
          return {
            label: language === 'bn' ? `মূল বৈশিষ্ট্য ${idx + 1}` : `Key Feature ${idx + 1}`,
            value: feat
          };
        });

    const warrantyRows = [
      { label: language === 'bn' ? 'ওয়্যারেন্টি' : 'Warranty', value: warrantyLabel },
      { label: language === 'bn' ? 'স্টক অবস্থা' : 'Availability', value: inStock ? (language === 'bn' ? 'স্টকে আছে' : 'In Stock') : (language === 'bn' ? 'স্টক শেষ' : 'Out of Stock') },
      { label: language === 'bn' ? 'প্যাকেজ ইউনিট' : 'Unit / Packaging', value: language === 'bn' && product.unit_bn ? product.unit_bn : (product.unit || '1 pcs') },
      ...(product.delivery_weight ? [{ label: language === 'bn' ? 'ওজন' : 'Shipping Weight', value: `${product.delivery_weight} kg`, mono: true }] : [])
    ];

    return [
      { title: language === 'bn' ? 'মৌলিক তথ্য' : 'Basic Information', rows: basicRows },
      { title: language === 'bn' ? 'টেকনিক্যাল হাইলাইটস' : 'Technical Highlights', rows: featureRows },
      { title: language === 'bn' ? 'ওয়্যারেন্টি ও প্যাকেজিং' : 'Warranty & Logistics', rows: warrantyRows }
    ];
  }, [product, keyFeatures, warrantyLabel, inStock, language, siteConfig.siteName]);

  const relatedProducts = useMemo(() => {
    const sameCat = catalogProducts.filter(
      (p) => p.id !== product.id && p.category?.toLowerCase() === product.category?.toLowerCase()
    );
    const others = catalogProducts.filter(
      (p) => p.id !== product.id && p.category?.toLowerCase() !== product.category?.toLowerCase()
    );
    return [...sameCat, ...others].slice(0, 4);
  }, [catalogProducts, product.id, product.category]);

  const allReviews = reviews;
  const totalReviewsCount = allReviews.length;
  const hasReviews = totalReviewsCount > 0;
  const displayRating = useMemo(() => {
    if (allReviews.length > 0) {
      const avg = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
      return avg.toFixed(1);
    }
    return null;
  }, [allReviews]);

  const ratingBreakdown = useMemo(() => {
    return [5, 4, 3, 2, 1].map((star) => {
      if (allReviews.length === 0) return { star, pct: 0 };
      const count = allReviews.filter((r) => Math.round(r.rating) === star).length;
      return { star, pct: Math.round((count / allReviews.length) * 100) };
    });
  }, [allReviews]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!imgRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    imgRef.current.style.transformOrigin = `${x}% ${y}%`;
    if (!isZoomed) setIsZoomed(true);
  };

  const handleMouseLeave = () => {
    setIsZoomed(false);
    if (imgRef.current) {
      imgRef.current.style.transformOrigin = 'center center';
    }
  };

  const handleShare = async () => {
    const shareText = `${product.name} — ${formatCurrency(effectivePrice)} at Alpha Tech`;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, text: shareText, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText}\n${window.location.href}`);
        showToast(language === 'bn' ? 'পণ্যের লিংক কপি করা হয়েছে' : 'Product details copied to clipboard', 'success');
      }
    } catch {
      // ignore user cancel
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reviewComment.trim().length < 5) {
      showToast(
        language === 'bn' ? 'কমপক্ষে ৫ অক্ষরের রিভিউ লিখুন' : 'Please write at least 5 characters in your review.',
        'error'
      );
      return;
    }

    requireAuth(async () => {
      setSubmittingReview(true);
      try {
        const res = await apiFetch('/api/reviews', {
          method: 'POST',
          body: JSON.stringify({
            product_id: product.id,
            rating: reviewRating,
            title: reviewTitle.trim() || null,
            comment: reviewComment.trim(),
          }),
        });
        if (res?.success && res?.data) {
          setReviews((prev) => [mapReviewRow(res.data), ...prev]);
          setReviewTitle('');
          setReviewComment('');
          setReviewRating(5);
          setShowReviewForm(false);
          showToast(
            language === 'bn' ? 'আপনার রিভিউ সফলভাবে যুক্ত হয়েছে!' : 'Thank you! Your review has been published.',
            'success'
          );
        }
      } catch (err: any) {
        showToast(
          err?.message || (language === 'bn' ? 'রিভিউ জমা দিতে ব্যর্থ হয়েছে' : 'Failed to submit review'),
          'error'
        );
      } finally {
        setSubmittingReview(false);
      }
    });
  };

  const scrollToSection = (sectionId: 'specifications' | 'description' | 'reviews') => {
    setActiveTab(sectionId);
    const el = document.getElementById(`pdp-${sectionId}`);
    if (el) {
      const yOffset = -130;
      const y = el.getBoundingClientRect().top + window.scrollY + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  return (
    <div className={`bg-[#F8FAFC] min-h-screen pb-24 md:pb-20 font-sans ${language === 'bn' ? 'font-bn' : ''}`}>
      {/* Clean Top Breadcrumb Strip */}
      <div className="bg-white border-b border-slate-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-slate-500 overflow-x-auto hide-scrollbar whitespace-nowrap">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 font-semibold text-[#0F172A] hover:text-[#2563EB] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={14} />
              <span>{t('home')}</span>
            </button>
            <ChevronRight size={13} className="text-slate-300 shrink-0" />
            <button
              type="button"
              onClick={() => onCategoryClick ? onCategoryClick(product.category) : onBack()}
              className="hover:text-[#2563EB] transition-colors font-medium cursor-pointer shrink-0"
            >
              {language === 'bn' && product.category_bn ? product.category_bn : product.category}
            </button>
            {product.brand && (
              <>
                <ChevronRight size={13} className="text-slate-300 shrink-0" />
                <span className="font-medium text-slate-600 shrink-0">{product.brand}</span>
              </>
            )}
            <ChevronRight size={13} className="text-slate-300 shrink-0" />
            <span className="text-[#0F172A] font-semibold truncate max-w-[220px] sm:max-w-xs">
              {language === 'bn' && product.name_bn ? product.name_bn : product.name}
            </span>
          </nav>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-8">
        {/* Primary Product Showcase & Purchase Module */}
        <div ref={heroSectionRef} className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left: Large Gallery with Interactive Hover Zoom */}
            <div className="lg:col-span-5 p-5 sm:p-8 lg:p-10 border-b lg:border-b-0 lg:border-r border-slate-100 flex flex-col items-center justify-between bg-white">
              <div className="w-full relative">
                {/* Discount Tag */}
                {discountPercent > 0 && (
                  <div className="absolute top-3 left-3 z-20 bg-[#2563EB] text-white px-2.5 py-1 rounded-md text-[11px] font-bold tracking-wide shadow-xs pointer-events-none tabular-nums">
                    -{discountPercent}% {language === 'bn' ? 'ছাড়' : 'OFF'}
                  </div>
                )}

                {/* Fullscreen Preview Trigger */}
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  aria-label={language === 'en' ? 'Open full gallery view' : 'বড় স্ক্রিনে ছবি দেখুন'}
                  className="absolute top-3 right-3 z-20 w-9 h-9 rounded-lg bg-white/95 border border-slate-200 text-slate-600 hover:text-[#2563EB] hover:border-[#2563EB]/40 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                >
                  <Maximize2 size={15} />
                </button>

                {/* Main Zoomable Image Viewport */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  onMouseEnter={() => { if (!mainImgFailed && activeImage) setIsZoomed(true); }}
                  onMouseMove={handleMouseMove}
                  onMouseLeave={handleMouseLeave}
                  onClick={() => { if (!mainImgFailed && activeImage) setIsZoomed((prev) => !prev); }}
                  className={`w-full aspect-square rounded-xl border border-slate-100 bg-white overflow-hidden flex items-center justify-center p-6 relative ${
                    mainImgFailed || !activeImage ? 'cursor-default' : isZoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
                  }`}
                >
                  {activeImage && !mainImgFailed ? (
                    <>
                      <img
                        ref={imgRef}
                        src={optimizeImageUrl(activeImage, 800)}
                        srcSet={buildResponsiveSrcSet(activeImage, [480, 800, 1200])}
                        sizes="(max-width: 1024px) 90vw, 480px"
                        alt={product.name}
                        width={600}
                        height={600}
                        decoding="async"
                        className={`w-full h-full object-contain transition-transform duration-300 ease-out select-none ${
                          isZoomed ? 'scale-[2.1]' : 'scale-100'
                        }`}
                        referrerPolicy="no-referrer"
                        onError={() => {
                          setMainImgFailed(true);
                          setIsZoomed(false);
                        }}
                      />
                      <div className="absolute bottom-3 right-3 bg-[#0F172A]/85 backdrop-blur-xs text-white text-[11px] font-semibold px-2.5 py-1 rounded-md flex items-center gap-1.5 pointer-events-none shadow-sm">
                        {isZoomed ? <ZoomOut size={13} /> : <ZoomIn size={13} />}
                        <span>
                          {isZoomed
                            ? language === 'bn' ? '২x জুম সক্রিয়' : '2x Zoom'
                            : language === 'bn' ? 'জুম করতে হোভার করুন' : 'Hover to Zoom'}
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center justify-center text-slate-300 gap-2">
                      <Cpu size={48} strokeWidth={1.5} />
                      <span className="text-xs font-semibold text-slate-400">
                        {language === 'bn' ? 'ছবি পাওয়া যায়নি' : 'Image unavailable'}
                      </span>
                    </div>
                  )}
                </motion.div>
              </div>

              {/* Gallery Thumbnails */}
              <div className="w-full mt-4 flex items-center justify-center gap-2.5 flex-wrap">
                {galleryImages.map((imgUrl, idx) => (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    aria-label={`${product.name} image ${idx + 1}`}
                    onClick={() => {
                      setActiveImage(imgUrl);
                      setMainImgFailed(false);
                      setIsZoomed(false);
                    }}
                    className={`w-16 h-16 rounded-lg bg-white p-1.5 border transition-all overflow-hidden cursor-pointer ${
                      activeImage === imgUrl
                        ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20'
                        : 'border-slate-200 hover:border-slate-300 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <SafeImage
                      src={imgUrl}
                      alt={`${product.name} view ${idx + 1}`}
                      width={64}
                      height={64}
                      targetWidth={128}
                      className="w-full h-full object-contain"
                      fallbackClassName="w-full h-full rounded"
                      fallbackIconSize={18}
                    />
                  </button>
                ))}
              </div>
            </div>

            {/* Right: Title, Metadata, Pricing, Key Specs & Purchase Controls */}
            <div className="lg:col-span-7 p-5 sm:p-8 lg:p-10 flex flex-col">
              {/* Quiet Unboxed Metadata Header (Zero-Pill Rule) */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500 mb-3">
                <span className="font-semibold text-[#2563EB]">
                  {product.brand || 'Alpha Tech'}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono tabular-nums text-slate-600">
                  SKU: {product.sku || product.id.toUpperCase()}
                </span>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className={`inline-flex items-center gap-1 font-semibold ${inStock ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {inStock ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
                  {inStock
                    ? (language === 'bn' ? 'স্টকে আছে' : 'In Stock')
                    : (language === 'bn' ? 'স্টক শেষ' : 'Out of Stock')}
                </span>
              </div>

              {/* Product Title */}
              <motion.h1
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="font-display font-extrabold text-2xl sm:text-3xl lg:text-[32px] text-[#0F172A] tracking-tight leading-snug text-balance mb-3"
              >
                {language === 'bn' && product.name_bn ? product.name_bn : product.name}
              </motion.h1>

              {/* Rating & Review Link */}
              <div className="flex flex-wrap items-center gap-3 pb-5 border-b border-slate-100">
                {hasReviews && displayRating ? (
                  <>
                    <div className="flex items-center gap-1 text-amber-400">
                      {[...Array(5)].map((_, i) => (
                        <Star
                          key={i}
                          size={15}
                          fill={i < Math.round(Number(displayRating)) ? 'currentColor' : 'none'}
                          stroke="currentColor"
                          strokeWidth={2}
                        />
                      ))}
                      <span className="text-sm font-bold text-[#0F172A] ml-1.5 tabular-nums">{displayRating}</span>
                    </div>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => scrollToSection('reviews')}
                      className="text-xs font-semibold text-slate-500 hover:text-[#2563EB] transition-colors cursor-pointer tabular-nums"
                    >
                      {totalReviewsCount} {language === 'bn' ? 'টি রিভিউ দেখুন' : 'Verified Reviews'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => scrollToSection('reviews')}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-[#2563EB] transition-colors cursor-pointer"
                  >
                    <Star size={14} className="text-slate-300" />
                    <span>{language === 'bn' ? 'এখনও কোনো রিভিউ নেই' : 'No reviews yet'}</span>
                  </button>
                )}
                {product.badge && (
                  <>
                    <span className="text-slate-300">|</span>
                    <span className="text-xs font-bold text-[#1E3A8A]">{product.badge}</span>
                  </>
                )}
              </div>

              {/* Price & Savings Block */}
              <div className="py-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-baseline gap-3 flex-wrap">
                    <span className="text-3xl sm:text-4xl font-extrabold text-[#2563EB] tracking-tight tabular-nums">
                      {formatCurrency(effectivePrice)}
                    </span>
                    {regularPrice > 0 && (
                      <span className="text-lg font-semibold text-slate-400 line-through tabular-nums">
                        {formatCurrency(regularPrice)}
                      </span>
                    )}
                    {savingsAmount > 0 && (
                      <span className="text-xs font-bold text-[#0F172A] bg-[#38BDF8]/25 px-2 py-0.5 rounded tabular-nums">
                        {language === 'bn' ? `সাশ্রয় ${formatCurrency(savingsAmount)}` : `Save ${formatCurrency(savingsAmount)}`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1.5">
                    {language === 'bn'
                      ? 'স্পেশাল ক্যাশ মূল্য · বিকাশ, নগদ ও ক্যাশ অন ডেলিভারি সুবিধা'
                      : 'Special Cash Price · Cash on Delivery, bKash & Nagad accepted'}
                  </p>
                </div>

                {/* Warranty Callout */}
                <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-2.5 flex items-center gap-2.5 shrink-0">
                  <ShieldCheck size={18} className="text-[#2563EB] shrink-0" />
                  <div>
                    <p className="text-[11px] font-bold text-[#0F172A] leading-tight">
                      {warrantyLabel}
                    </p>
                  </div>
                </div>
              </div>

              {/* Key Features Summary (Star Tech signature spec block) */}
              <div className="py-5 border-b border-slate-100">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-bold text-[#0F172A]">
                    {language === 'bn' ? 'মূল স্পেসিফিকেশন' : 'Key Features'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => scrollToSection('specifications')}
                    className="text-xs font-semibold text-[#2563EB] hover:text-[#1E3A8A] hover:underline transition-colors cursor-pointer"
                  >
                    {language === 'bn' ? 'বিস্তারিত স্পেসিফিকেশন →' : 'View Full Specs →'}
                  </button>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-[13px] text-slate-600">
                  {keyFeatures.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] mt-1.5 shrink-0" />
                      <span className="leading-snug">{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Quantity Selector & Primary Purchase Suite */}
              <div className="pt-6 space-y-4">
                <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                  {/* Quantity Stepper */}
                  <div className="inline-flex items-center border border-slate-200 rounded-xl bg-[#F8FAFC] p-1 gap-1">
                    <IconButton
                      variant="outline"
                      size="sm"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label="Decrease quantity"
                    >
                      <Minus size={15} strokeWidth={2.5} />
                    </IconButton>
                    <span className="w-10 text-center text-sm font-bold text-[#0F172A] tabular-nums">
                      {quantity}
                    </span>
                    <IconButton
                      variant="outline"
                      size="sm"
                      onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                      disabled={!inStock || quantity >= 99}
                      aria-label="Increase quantity"
                    >
                      <Plus size={15} strokeWidth={2.5} />
                    </IconButton>
                  </div>

                  {/* Add to Cart */}
                  <Button
                    variant="primary"
                    size="lg"
                    disabled={!inStock}
                    onClick={() => addToCart(product, quantity)}
                    leftIcon={<ShoppingCart size={17} />}
                    className="flex-1 min-w-[140px]"
                  >
                    {t('add_to_cart')}
                  </Button>

                  {/* Buy Now */}
                  <Button
                    variant="secondary"
                    size="lg"
                    disabled={!inStock}
                    onClick={() => onBuyNow?.(quantity)}
                    leftIcon={<Zap size={16} className="text-[#38BDF8]" />}
                    className="flex-1 min-w-[130px]"
                  >
                    {language === 'bn' ? 'এখনই কিনুন' : 'Buy Now'}
                  </Button>
                </div>

                {/* Secondary Action Controls: Wishlist & Share */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    variant={isWishlisted ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => toggleWishlist(product)}
                    leftIcon={<Heart size={14} fill={isWishlisted ? 'currentColor' : 'none'} />}
                  >
                    {isWishlisted ? (language === 'bn' ? 'উইশলিস্টে আছে' : 'Saved in Wishlist') : (language === 'bn' ? 'উইশলিস্ট' : 'Add to Wishlist')}
                  </Button>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleShare}
                    leftIcon={<Share2 size={14} />}
                    className="sm:ml-auto"
                  >
                    {language === 'bn' ? 'শেয়ার' : 'Share'}
                  </Button>
                </div>

                {/* Clean 2-column Trust Bar */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2.5 text-xs text-slate-600">
                    <BadgeCheck size={17} className="text-[#2563EB] shrink-0" />
                    <span className="font-medium">{language === 'bn' ? '১০০% আসল ও সিলড পণ্য' : '100% Genuine Sealed Unit'}</span>
                  </div>
                  <div className="flex items-center gap-2.5 text-xs text-slate-600">
                    <Truck size={17} className="text-[#2563EB] shrink-0" />
                    <span className="font-medium">{language === 'bn' ? 'সারা দেশে দ্রুত কুরিয়ার' : 'Fast Nationwide Dispatch'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section Navigation Tabs */}
        <div className="bg-white rounded-xl border border-slate-200/80 p-1.5 flex items-center gap-1 overflow-x-auto hide-scrollbar">
          {[
            { id: 'specifications' as const, label: language === 'bn' ? 'স্পেসিফিকেশন' : 'Specification' },
            { id: 'description' as const, label: language === 'bn' ? 'বিবরণ' : 'Description' },
            { id: 'reviews' as const, label: language === 'bn' ? `রিভিউ (${totalReviewsCount})` : `Reviews (${totalReviewsCount})` }
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => scrollToSection(tab.id)}
                className={`relative px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive ? 'text-white' : 'text-slate-600 hover:text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="pdpSectionTab"
                    transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                    className="absolute inset-0 bg-[#2563EB] rounded-lg"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Main Content Split: Specifications + Description + Reviews (Left 8) & Fulfillment Sidebar (Right 4) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-8">
            {/* Detailed Specifications Table */}
            <section id="pdp-specifications" className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-2xs">
              <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display font-extrabold text-xl text-[#0F172A]">
                    {language === 'bn' ? 'বিস্তারিত স্পেসিফিকেশন' : 'Specification'}
                  </h2>
                  {detailLoading && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB]">
                      <Loader2 size={13} className="animate-spin" />
                      <span>{language === 'bn' ? 'লোড হচ্ছে...' : 'Loading details...'}</span>
                    </span>
                  )}
                </div>
                <span className="text-xs font-mono text-slate-400 tabular-nums">
                  {product.sku || product.id.toUpperCase()}
                </span>
              </div>

              {detailError && (
                <div className="mb-5 p-3 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-between gap-3 text-xs text-amber-900">
                  <span>{detailError}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => loadFullDetails(true)}
                    leftIcon={<RefreshCw size={12} />}
                  >
                    {language === 'bn' ? 'আবার চেষ্টা' : 'Retry'}
                  </Button>
                </div>
              )}

              <div className="space-y-6">
                {specSections.map((group) => (
                  <div key={group.title} className="overflow-hidden rounded-xl border border-slate-200/80">
                    <div className="bg-[#F8FAFC] px-4 py-2.5 border-b border-slate-200/80 text-xs font-bold text-[#1E3A8A]">
                      {group.title}
                    </div>
                    <div className="divide-y divide-slate-100">
                      {group.rows.map((row, idx) => (
                        <div
                          key={`${row.label}-${idx}`}
                          className={`grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4 px-4 py-3 text-xs sm:text-[13px] ${
                            idx % 2 === 0 ? 'bg-white' : 'bg-[#F8FAFC]/50'
                          }`}
                        >
                          <div className="font-semibold text-slate-500">{row.label}</div>
                          <div className={`sm:col-span-2 font-semibold text-[#0F172A] ${row.mono ? 'font-mono tabular-nums' : ''}`}>
                            {row.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Product Description */}
            <section id="pdp-description" className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-2xs">
              <h2 className="font-display font-extrabold text-xl text-[#0F172A] mb-4 pb-4 border-b border-slate-100">
                {language === 'bn' ? 'পণ্যের বিবরণ' : 'Description'}
              </h2>
              <div className="space-y-4 text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-3xl">
                {detailLoading && !product.description && !product.description_bn ? (
                  <div className="space-y-2 py-2" aria-busy="true">
                    <div className="h-4 w-full rounded bg-slate-100 animate-pulse" />
                    <div className="h-4 w-5/6 rounded bg-slate-100 animate-pulse" />
                    <div className="h-4 w-3/4 rounded bg-slate-100 animate-pulse" />
                  </div>
                ) : (
                  <p className="text-[#0F172A] font-medium">
                    {language === 'bn' && product.description_bn
                      ? product.description_bn
                      : product.description ||
                        product.short_description ||
                        `Experience reliable performance and genuine hardware engineering with the ${product.name} from Alpha Tech.`}
                  </p>
                )}
                <p>
                  {language === 'bn'
                    ? `আলফা টেক থেকে সংগৃহীত প্রতিটি ${product.name_bn || product.name} সরাসরি অনুমোদিত ডিস্ট্রিবিউটর থেকে সরবরাহকৃত। আমাদের ১০০ ফিট মাদানী অ্যাভিনিউ শোরুম ও ল্যাব থেকে ফ্যাক্টরি-সিলড অবস্থায় যাচাই করে ডেলিভারি করা হয়।`
                    : `Every ${product.name} stocked at Alpha Tech is sourced directly from authorized distributors in Bangladesh and inspected at our 100 Feet Madani Avenue store before dispatch so you receive authentic performance and full official warranty protection.`}
                </p>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-xs sm:text-sm text-slate-700">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-[#2563EB] shrink-0" />
                    <span>{language === 'bn' ? 'অফিসিয়াল ব্র্যান্ড ইনভয়েস ও সিরিয়াল ভেরিফাইড' : 'Verifiable serial number & distributor invoice'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-[#2563EB] shrink-0" />
                    <span>{language === 'bn' ? 'অ্যান্টি-স্ট্যাটিক নিরাপদ প্যাকেজিং' : 'Anti-static & shock-resistant packaging'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-[#2563EB] shrink-0" />
                    <span>{language === 'bn' ? 'ঢাকা ও সমগ্র বাংলাদেশে এক্সপ্রেস ডেলিভারি' : 'Express Dhaka delivery & 64-district courier'}</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={15} className="text-[#2563EB] shrink-0" />
                    <span>{warrantyLabel}</span>
                  </li>
                </ul>
              </div>
            </section>

            {/* Customer Reviews */}
            <section id="pdp-reviews" className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100">
                <div>
                  <h2 className="font-display font-extrabold text-xl text-[#0F172A]">
                    {language === 'bn' ? `কাস্টমার রিভিউ (${totalReviewsCount})` : `Reviews (${totalReviewsCount})`}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {language === 'bn'
                      ? 'যাচাইকৃত ক্রেতাদের অভিজ্ঞতা ও মতামত'
                      : 'Verified hardware buyers from Dhaka & across Bangladesh'}
                  </p>
                </div>

                <Button
                  variant={showReviewForm ? 'outline' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    if (showReviewForm) {
                      setShowReviewForm(false);
                    } else {
                      requireAuth(() => setShowReviewForm(true));
                    }
                  }}
                  className="self-start sm:self-auto"
                >
                  {showReviewForm
                    ? (language === 'bn' ? 'বাতিল করুন' : 'Close Form')
                    : (language === 'bn' ? 'রিভিউ লিখুন' : 'Write a Review')}
                </Button>
              </div>

              {/* Rating Summary Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 py-6 border-b border-slate-100 items-center">
                <div className="sm:col-span-4 flex flex-col items-center sm:items-start">
                  <div className="text-4xl font-extrabold text-[#0F172A] tabular-nums">
                    {hasReviews && displayRating ? displayRating : '—'}
                  </div>
                  <div className={`flex items-center gap-1 my-1.5 ${hasReviews ? 'text-amber-400' : 'text-slate-300'}`}>
                    {[...Array(5)].map((_, i) => (
                      <Star
                        key={i}
                        size={15}
                        fill={hasReviews && displayRating && i < Math.round(Number(displayRating)) ? 'currentColor' : 'none'}
                      />
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 tabular-nums">
                    {totalReviewsCount > 0
                      ? (language === 'bn' ? `মোট ${totalReviewsCount} টি রিভিউ` : `Based on ${totalReviewsCount} reviews`)
                      : (language === 'bn' ? 'এখনও কোনো রিভিউ নেই' : 'No reviews yet')}
                  </p>
                </div>
                <div className="sm:col-span-8 space-y-1.5">
                  {ratingBreakdown.map((row) => (
                    <div key={row.star} className="flex items-center gap-3 text-xs">
                      <span className="w-10 font-semibold text-slate-600 tabular-nums">{row.star} ★</span>
                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#2563EB] rounded-full transition-all"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                      <span className="w-9 text-right text-slate-500 tabular-nums">{row.pct}%</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Interactive Write a Review Form */}
              <AnimatePresence>
                {showReviewForm && (
                  <motion.form
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    onSubmit={handleSubmitReview}
                    className="overflow-hidden border-b border-slate-100"
                  >
                    <div className="py-6 space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-[#0F172A] mb-2">
                          {language === 'bn' ? 'আপনার রেটিং' : 'Your Rating'}
                        </label>
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((starVal) => (
                            <button
                              key={starVal}
                              type="button"
                              aria-label={`Rate ${starVal} star${starVal > 1 ? 's' : ''}`}
                              onClick={() => setReviewRating(starVal)}
                              className="p-1 text-amber-400 hover:scale-110 transition-transform cursor-pointer"
                            >
                              <Star size={20} fill={starVal <= reviewRating ? 'currentColor' : 'none'} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-600 font-semibold flex items-center">
                          {backendUser?.name || (language === 'bn' ? 'নিবন্ধিত ক্রেতা' : 'Registered Buyer')}
                        </div>
                        <FormInput
                          type="text"
                          value={reviewTitle}
                          onChange={(e) => setReviewTitle(e.target.value)}
                          placeholder={language === 'bn' ? 'রিভিউ শিরোনাম (ঐচ্ছিক)' : 'Review Headline (Optional)'}
                        />
                      </div>
                      <FormTextarea
                        required
                        minLength={5}
                        rows={3}
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        placeholder={language === 'bn' ? 'এই পণ্যটি সম্পর্কে আপনার অভিজ্ঞতা লিখুন...' : 'Share your experience with this hardware...'}
                      />
                      <Button
                        type="submit"
                        variant="primary"
                        size="md"
                        loading={submittingReview}
                        loadingText={language === 'bn' ? 'সাবমিট হচ্ছে...' : 'Submitting...'}
                      >
                        {language === 'bn' ? 'রিভিউ সাবমিট করুন' : 'Submit Review'}
                      </Button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Review Cards List */}
              <div className="divide-y divide-slate-100">
                {reviewsLoading ? (
                  <p className="py-6 text-sm text-slate-400">
                    {language === 'bn' ? 'রিভিউ লোড হচ্ছে...' : 'Loading customer reviews...'}
                  </p>
                ) : allReviews.length === 0 ? (
                  <p className="py-8 text-sm text-slate-500 text-center">
                    {language === 'bn'
                      ? 'এই পণ্যের জন্য এখনও কোনো রিভিউ দেওয়া হয়নি। প্রথম রিভিউটি আপনিই দিন!'
                      : 'No customer reviews yet for this product. Be the first to share your feedback!'}
                  </p>
                ) : (
                  allReviews.map((rev) => (
                    <div key={rev.id} className="py-5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="font-bold text-sm text-[#0F172A]">{rev.author}</span>
                          {rev.verified && (
                            <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                              <CheckCircle2 size={12} />
                              {language === 'bn' ? 'যাচাইকৃত ক্রেতা' : 'Verified Buyer'}
                            </span>
                          )}
                        </div>
                        <span className="text-xs text-slate-400">{rev.date}</span>
                      </div>
                      <div className="flex items-center gap-1 text-amber-400">
                        {[...Array(5)].map((_, i) => (
                          <Star key={i} size={13} fill={i < rev.rating ? 'currentColor' : 'none'} />
                        ))}
                        <span className="text-xs font-bold text-[#0F172A] ml-2">{rev.title}</span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{rev.comment}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>

          {/* Right Sidebar: Showroom Pickup */}
          <aside id="pdp-showroom" className="lg:col-span-4 space-y-6">
            <div className="bg-[#0F172A] rounded-2xl p-6 text-white space-y-4">
              <p className="text-xs font-bold text-[#38BDF8] uppercase tracking-wider">
                {language === 'bn' ? 'সরাসরি শোরুম পিকআপ' : 'Showroom Pickup'}
              </p>
              <h3 className="font-display font-bold text-lg leading-snug">
                {siteConfig.siteName || 'Alpha Tech'} — {language === 'bn' ? (siteConfig.topBarAddress_bn || 'নতুন বাজার, ঢাকা') : (siteConfig.topBarAddress || 'Natun Bazar, Dhaka')}
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                {language === 'bn'
                  ? (siteConfig.address_bn || 'খান্দকার ছামির উদ্দিন মার্কেট, দোকান নং ০৮, ১০০ ফিট মাদানী অ্যাভিনিউ রোড, ভাটারা, ঢাকা।')
                  : (siteConfig.address || 'Khandakar Shamir Uddin Market, Shop 08, 100 Feet Madani Avenue Road, Natun Bazar, Vatara, Dhaka.')}
              </p>
              <a
                href={`https://wa.me/${(() => {
                  const digits = (siteConfig.topBar?.whatsapp || siteConfig.topBar?.phone || '01996321472').replace(/[^0-9]/g, '');
                  return digits.startsWith('88') ? digits : `88${digits}`;
                })()}?text=${encodeURIComponent(`Hello ${siteConfig.siteName || 'Alpha Tech'}! I have a question about ${product.name} (SKU: ${product.sku || product.id})`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClasses({ variant: 'primary', size: 'md', fullWidth: true })}
              >
                <span>{language === 'bn' ? 'হোয়াটসঅ্যাপে জিজ্ঞাসা করুন' : 'Ask Expert on WhatsApp'}</span>
              </a>
            </div>
          </aside>
        </div>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <section id="pdp-related" className="pt-4">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#0F172A]">
                  {language === 'bn' ? 'সংশ্লিষ্ট পণ্যসমূহ' : 'Related Products'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {language === 'bn' ? 'এই ক্যাটাগরির আরও জনপ্রিয় হার্ডওয়্যার' : 'Similar hardware you may also consider'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onCategoryClick ? onCategoryClick(product.category) : onBack()}
                className="text-xs font-bold text-[#2563EB] hover:text-[#1E3A8A] transition-colors cursor-pointer"
              >
                {language === 'bn' ? 'সব দেখুন →' : 'View Category →'}
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 md:gap-5">
              {relatedProducts.map((rel) => (
                <ProductCard
                  key={rel.id}
                  product={rel}
                  onQuickView={onQuickView}
                  onBuyNow={onDirectBuyNow}
                  onProductClick={(selectedRel) => {
                    onProductSelect?.(selectedRel);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Sticky Bottom Purchase Controls — positioned cleanly above BottomNav Cart FAB on mobile */}
      <AnimatePresence>
        {showStickyBar && (
          <motion.div
            initial={{ y: 80, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 80, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed bottom-[72px] md:bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-[0_-8px_25px_rgba(15,23,42,0.08)]"
          >
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                <SafeImage
                  src={activeImage}
                  alt={product.name}
                  width={40}
                  height={40}
                  targetWidth={80}
                  className="w-10 h-10 rounded-lg object-contain bg-[#F8FAFC] border border-slate-200 p-1 shrink-0 hidden sm:block"
                  fallbackClassName="w-10 h-10 rounded-lg border border-slate-200 shrink-0 hidden sm:flex"
                  fallbackIconSize={16}
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-[#0F172A] truncate">
                    {language === 'bn' && product.name_bn ? product.name_bn : product.name}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-extrabold text-[#2563EB] tabular-nums">
                      {formatCurrency(effectivePrice)}
                    </span>
                    {regularPrice > 0 && (
                      <span className="text-xs text-slate-400 line-through tabular-nums hidden sm:inline">
                        {formatCurrency(regularPrice)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={!inStock}
                  onClick={() => addToCart(product, quantity)}
                  leftIcon={<ShoppingCart size={14} />}
                  className="px-2.5 sm:px-4"
                >
                  <span className="hidden xs:inline sm:inline">{t('add_to_cart')}</span>
                  <span className="xs:hidden sm:hidden">{t('add')}</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!inStock}
                  onClick={() => onBuyNow?.(quantity)}
                  className="px-2.5 sm:px-4"
                >
                  {language === 'bn' ? 'এখনই কিনুন' : 'Buy Now'}
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Fullscreen Lightbox Modal */}
      <Modal
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
        title={language === 'bn' && product.name_bn ? product.name_bn : product.name}
        size="2xl"
        zIndexClass="z-[150]"
      >
        <div className="aspect-square max-h-[65vh] mx-auto flex items-center justify-center p-4 bg-slate-50 rounded-2xl">
          <SafeImage
            src={activeImage}
            alt={product.name}
            width={600}
            height={600}
            targetWidth={1000}
            responsiveWidths={[480, 800, 1200]}
            sizes="(max-width: 768px) 90vw, 600px"
            className="w-full h-full object-contain"
            fallbackClassName="w-full h-full rounded-2xl"
            fallbackIconSize={52}
          />
        </div>
        {galleryImages.length > 1 && (
          <div className="flex items-center justify-center gap-2.5 mt-4 flex-wrap">
            {galleryImages.map((imgUrl, idx) => (
              <button
                key={`lb-${idx}`}
                type="button"
                aria-label={`View gallery image ${idx + 1}`}
                onClick={() => {
                  setActiveImage(imgUrl);
                  setMainImgFailed(false);
                }}
                className={`w-14 h-14 rounded-lg border p-1 cursor-pointer overflow-hidden ${
                  activeImage === imgUrl ? 'border-[#2563EB] ring-2 ring-[#2563EB]/20' : 'border-slate-200'
                }`}
              >
                <SafeImage
                  src={imgUrl}
                  alt=""
                  width={56}
                  height={56}
                  targetWidth={112}
                  className="w-full h-full object-contain"
                  fallbackClassName="w-full h-full rounded"
                  fallbackIconSize={16}
                />
              </button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
