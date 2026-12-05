import { Brand, Category, HeroSlide, Order, Product, Testimonial } from '@/types';

function parseJsonArray(val: unknown): any[] {
  if (Array.isArray(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

export function mapProduct(raw: any): Product {
  const image = raw.image || raw.primary_image_url || '';
  const images =
    Array.isArray(raw.images) && raw.images.length > 0
      ? raw.images
      : image
        ? [image]
        : [];
  const hasStockField =
    (raw.stock !== undefined && raw.stock !== null && raw.stock !== '') ||
    (raw.stock_qty !== undefined && raw.stock_qty !== null && raw.stock_qty !== '');
  const stock = hasStockField ? Math.max(0, Number(raw.stock_qty ?? raw.stock ?? 0)) : undefined;
  const reservedQty =
    raw.reserved_qty !== undefined && raw.reserved_qty !== null && raw.reserved_qty !== ''
      ? Math.max(0, Number(raw.reserved_qty))
      : undefined;
  const availableQty =
    raw.available_qty !== undefined && raw.available_qty !== null && raw.available_qty !== ''
      ? Math.max(0, Number(raw.available_qty))
      : stock !== undefined
        ? Math.max(0, stock - (reservedQty ?? 0))
        : undefined;
  const lowStockThreshold =
    raw.low_stock_threshold !== undefined && raw.low_stock_threshold !== null && raw.low_stock_threshold !== ''
      ? Math.max(0, Number(raw.low_stock_threshold))
      : undefined;

  const explicitOutOfStock = raw.status === 'Out of Stock';
  const inStock = explicitOutOfStock
    ? false
    : typeof raw.in_stock === 'boolean'
      ? raw.in_stock
      : typeof raw.inStock === 'boolean'
        ? raw.inStock
        : availableQty !== undefined
          ? availableQty > 0
          : stock !== undefined
            ? stock > 0
            : true;

  const rawOrigPrice = raw.originalPrice ?? raw.original_price ?? raw.regular_price;
  const originalPrice =
    rawOrigPrice !== undefined && rawOrigPrice !== null && Number(rawOrigPrice) > 0
      ? Number(rawOrigPrice)
      : undefined;

  return {
    ...raw,
    id: String(raw.id || ''),
    slug: raw.slug || '',
    name: raw.name || '',
    name_bn: raw.name_bn || undefined,
    categoryId: raw.category_id || raw.categoryId || '',
    category: raw.category_name || raw.category || raw.category_id || '',
    category_bn: raw.category_bn || undefined,
    subcategoryId: raw.subcategory_id || raw.subcategoryId || '',
    subcategory: raw.subcategory_name || raw.subcategory || raw.subcategory_id || undefined,
    brandId: raw.brand_id || raw.brandId || '',
    short_description: raw.short_description || undefined,
    short_description_bn: raw.short_description_bn || undefined,
    description: raw.description || '',
    description_bn: raw.description_bn || undefined,
    specs: Array.isArray(raw.specs) ? raw.specs : parseJsonArray(raw.specs_json),
    warranty: raw.warranty || undefined,
    warranty_bn: raw.warranty_bn || undefined,
    price: Number(raw.price || 0),
    discount_price:
      raw.discount_price !== undefined && raw.discount_price !== null
        ? Number(raw.discount_price)
        : undefined,
    originalPrice,
    stock,
    inStock,
    in_stock: inStock,
    reserved_qty: reservedQty,
    available_qty: availableQty,
    low_stock_threshold: lowStockThreshold,
    is_low_stock:
      typeof raw.is_low_stock === 'boolean'
        ? raw.is_low_stock
        : availableQty !== undefined && lowStockThreshold !== undefined
          ? availableQty <= lowStockThreshold
          : undefined,
    unit: raw.unit || 'pcs',
    unit_bn: raw.unit_bn || undefined,
    brand: raw.brand_name || raw.brand || raw.brand_id || '',
    brand_bn: raw.brand_bn || undefined,
    sku: raw.sku || '',
    barcode: raw.barcode || undefined,
    tags: Array.isArray(raw.tags) ? raw.tags : parseJsonArray(raw.tags_json),
    delivery_weight:
      raw.delivery_weight !== undefined && raw.delivery_weight !== null
        ? Number(raw.delivery_weight)
        : undefined,
    image,
    images,
    rating:
      Number(raw.reviewsCount ?? raw.reviews_count ?? 0) > 0 &&
      raw.rating !== undefined &&
      raw.rating !== null
        ? Number(raw.rating)
        : 0,
    featured: Boolean(raw.featured),
    best_seller: Boolean(raw.best_seller),
    flash_sale: Boolean(raw.flash_sale),
    trending: Boolean(raw.trending),
    isNew: Boolean(raw.isNew ?? raw.is_new),
    claimedPercent:
      raw.claimedPercent !== undefined
        ? Number(raw.claimedPercent)
        : raw.claimed_percent !== undefined && raw.claimed_percent !== null
          ? Number(raw.claimed_percent)
          : undefined,
    status: raw.status || (inStock ? 'Active' : 'Out of Stock'),
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
    discount:
      raw.discount !== undefined
        ? Number(raw.discount)
        : raw.discount_percent !== undefined && raw.discount_percent !== null
          ? Number(raw.discount_percent)
          : undefined,
    reviewsCount: Number(raw.reviewsCount ?? raw.reviews_count ?? 0),
    badge: raw.badge || undefined,
    created_at: raw.created_at,
    updated_at: raw.updated_at,
  };
}

export function mapCategory(raw: any): Category {
  const categoryId = String(raw.id || '');
  const rawSubs = Array.isArray(raw.subcategories) ? raw.subcategories : [];

  const subcategoryItems = rawSubs
    .map((s: any, idx: number) => {
      if (typeof s === 'string') {
        const name = s.trim();
        if (!name) return null;
        return {
          id: `sub-${categoryId}-${idx}`,
          category_id: categoryId,
          slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
          name,
          order: idx + 1,
          enabled: true,
          brands: [],
        };
      }
      if (!s || !s.name) return null;
      const rawBrands = Array.isArray(s.brands) ? s.brands : [];
      const brands = rawBrands
        .filter((b: any) => b && b.name)
        .map((b: any, bIdx: number) => ({
          id: String(b.id || ''),
          slug: String(b.slug || ''),
          name: String(b.name || ''),
          name_bn: b.name_bn || undefined,
          logo: b.logo || b.logo_url || '',
          color: b.color || '#2563EB',
          order: Number(b.display_order ?? b.order ?? bIdx + 1),
          enabled: b.enabled === undefined ? true : Boolean(b.enabled),
        }))
        .sort(
          (a: any, b: any) =>
            Number(a.order ?? 0) - Number(b.order ?? 0) ||
            String(a.name || '').localeCompare(String(b.name || ''))
        );

      return {
        id: String(s.id || `sub-${categoryId}-${idx}`),
        category_id: String(s.category_id || categoryId),
        slug: String(s.slug || ''),
        name: String(s.name || ''),
        name_bn: s.name_bn || undefined,
        order: Number(s.display_order ?? s.order ?? idx + 1),
        enabled: s.enabled === undefined ? true : Boolean(s.enabled),
        brands,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort(
      (a, b) =>
        Number(a.order ?? 0) - Number(b.order ?? 0) ||
        String(a.name || '').localeCompare(String(b.name || ''))
    );

  const subcategories: string[] = subcategoryItems
    .filter((s) => s.enabled !== false)
    .map((s) => s.name);

  return {
    ...raw,
    id: categoryId,
    slug: raw.slug || '',
    name: raw.name || '',
    name_bn: raw.name_bn || undefined,
    image: raw.image || raw.image_url || '',
    cloudinary_public_id: raw.cloudinary_public_id || null,
    itemCount: Number(raw.itemCount ?? raw.product_count ?? raw.item_count ?? 0),
    bgColor: raw.bgColor || raw.bg_color || '#FFFFFF',
    textColor: raw.textColor || raw.text_color || '#0F172A',
    order: Number(raw.order ?? raw.display_order ?? 0),
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
    subcategories,
    subcategoryItems,
  };
}

export function mapBrand(raw: any): Brand {
  const subcategoryIds = Array.isArray(raw.subcategory_ids)
    ? raw.subcategory_ids.map(String)
    : Array.isArray(raw.subcategoryIds)
      ? raw.subcategoryIds.map(String)
      : [];

  return {
    ...raw,
    id: String(raw.id || ''),
    slug: raw.slug || '',
    name: raw.name || '',
    name_bn: raw.name_bn || undefined,
    tagline: raw.tagline || undefined,
    tagline_bn: raw.tagline_bn || undefined,
    category: raw.category || raw.category_label || '',
    popularItem: raw.popularItem || raw.popular_item || '',
    popularItem_bn: raw.popularItem_bn || raw.popular_item_bn || undefined,
    logo: raw.logo || raw.logo_url || '',
    color: raw.color || '#2563EB',
    order: Number(raw.order ?? raw.display_order ?? 0),
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
    subcategoryIds,
  };
}

function normalizeBannerPosition(rawPos: unknown): 'main_slider' | 'side_top' | 'side_bottom' {
  if (rawPos === 'side_top' || rawPos === 'side_bottom' || rawPos === 'main_slider') {
    return rawPos;
  }
  return 'main_slider';
}

export function mapHeroSlide(raw: any): HeroSlide {
  const image = raw.image || raw.image_url || '';
  const destinationUrl = raw.destinationUrl ?? raw.destination_url ?? null;
  const openInNewTab = Boolean(raw.openInNewTab ?? raw.open_in_new_tab ?? false);
  const cloudinaryPublicId = raw.cloudinaryPublicId ?? raw.cloudinary_public_id ?? null;

  return {
    ...raw,
    id: String(raw.id || ''),
    badgeText: raw.badgeText ?? raw.badge_text ?? undefined,
    badgeText_bn: raw.badgeText_bn ?? raw.badge_text_bn ?? undefined,
    title: raw.title ?? undefined,
    title_bn: raw.title_bn ?? undefined,
    subtitle: raw.subtitle ?? undefined,
    subtitle_bn: raw.subtitle_bn ?? undefined,
    discountText: raw.discountText ?? raw.discount_text ?? undefined,
    discountText_bn: raw.discountText_bn ?? raw.discount_text_bn ?? undefined,
    buttonText: raw.buttonText ?? raw.button_text ?? undefined,
    buttonText_bn: raw.buttonText_bn ?? raw.button_text_bn ?? undefined,
    image,
    image_url: image,
    cloudinaryPublicId,
    cloudinary_public_id: cloudinaryPublicId,
    position: normalizeBannerPosition(raw.position),
    categoryId: raw.categoryId ?? raw.category_id ?? undefined,
    destinationUrl: typeof destinationUrl === 'string' && destinationUrl.trim() ? destinationUrl.trim() : null,
    destination_url: typeof destinationUrl === 'string' && destinationUrl.trim() ? destinationUrl.trim() : null,
    openInNewTab,
    open_in_new_tab: openInNewTab,
    order: Number(raw.order ?? raw.display_order ?? 0),
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
    createdAt: raw.createdAt ?? raw.created_at ?? undefined,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? undefined,
  };
}

export function mapTestimonial(raw: any): Testimonial {
  return {
    ...raw,
    id: String(raw.id || ''),
    name: raw.name || raw.author || '',
    location: raw.location || '',
    role: raw.role || 'Verified Buyer',
    avatar: raw.avatar || raw.avatar_url || '',
    rating: Number(raw.rating ?? 5),
    date: raw.date || raw.review_date || '',
    service: raw.service || '',
    reviewEn: raw.reviewEn || raw.review_en || raw.review || '',
    reviewBn: raw.reviewBn || raw.review_bn || '',
    order: Number(raw.order ?? raw.display_order ?? 0),
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
  };
}

export function mapDeliveryArea(raw: any) {
  return {
    ...raw,
    id: String(raw.id || ''),
    name: raw.name || '',
    name_bn: raw.name_bn || undefined,
    shippingCharge: Number(raw.shippingCharge ?? raw.shipping_charge ?? raw.fee ?? 0),
    estimatedDays: raw.estimatedDays ?? raw.estimated_days ?? undefined,
    estimatedDays_bn: raw.estimatedDays_bn ?? raw.estimated_days_bn ?? undefined,
    active: raw.active === undefined ? true : Boolean(raw.active),
  };
}

export function mapOrderItem(raw: any) {
  return {
    ...raw,
    id: String(raw.product_id || raw.id || ''),
    name: raw.name || raw.product_name || 'N/A',
    name_bn: raw.name_bn || raw.product_name_bn || undefined,
    sku: raw.sku || raw.product_sku || '',
    category: raw.category || raw.product_category || '',
    image: raw.image || raw.product_image || '',
    price: Number(raw.price ?? raw.unit_price ?? 0),
    quantity: Number(raw.quantity ?? 1),
    unit: raw.unit || 'pcs',
  };
}

export function mapOrder(raw: any): Order & Record<string, any> {
  const fullName = String(raw.shipping_name || raw.guest_name || '').trim();
  const nameParts = fullName ? fullName.split(/\s+/) : [];
  const fallbackFirst = nameParts[0] || '';
  const fallbackLast = nameParts.slice(1).join(' ') || '';

  const customer = raw.customer
    ? {
        firstName: raw.customer.firstName || fallbackFirst,
        lastName: raw.customer.lastName ?? fallbackLast,
        email: raw.customer.email ?? raw.shipping_email ?? raw.guest_email ?? '',
        phone: raw.customer.phone ?? raw.shipping_phone ?? raw.guest_phone ?? '',
        address: raw.customer.address ?? raw.shipping_address ?? '',
        city: raw.customer.city ?? raw.shipping_city ?? '',
        postalCode: raw.customer.postalCode ?? raw.shipping_postal_code ?? '',
      }
    : {
        firstName: fallbackFirst,
        lastName: fallbackLast,
        email: raw.shipping_email || raw.guest_email || '',
        phone: raw.shipping_phone || raw.guest_phone || '',
        address: raw.shipping_address || '',
        city: raw.shipping_city || '',
        postalCode: raw.shipping_postal_code || '',
      };

  const createdAt = raw.createdAt || raw.created_at || new Date().toISOString();
  const updatedAt = raw.updatedAt || raw.updated_at || createdAt;
  const status = (raw.status || raw.order_status || 'Pending') as Order['status'];

  const rawPayStatus = String(raw.paymentStatus || raw.payment_status || raw.payment_record_status || 'PENDING').toUpperCase();
  const normalizedPaymentStatus = rawPayStatus === 'UNPAID' ? 'PENDING' : rawPayStatus;

  const paymentDetails =
    raw.paymentDetails ||
    (raw.sender_number || raw.transaction_id || raw.bank_name || raw.sender_account || raw.has_proof
      ? {
          senderNumber: String(raw.sender_number || ''),
          transactionId: String(raw.transaction_id || raw.trx_id || ''),
          bankName: raw.bank_name ? String(raw.bank_name) : undefined,
          senderAccount: raw.sender_account ? String(raw.sender_account) : undefined,
          hasProof: Boolean(raw.has_proof),
        }
      : raw.payment_details
        ? {
            senderNumber: String(raw.payment_details.sender_number || ''),
            transactionId: String(raw.payment_details.transaction_id || raw.payment_details.trx_id || ''),
            bankName: raw.payment_details.bank_name ? String(raw.payment_details.bank_name) : undefined,
            senderAccount: raw.payment_details.sender_account ? String(raw.payment_details.sender_account) : undefined,
            hasProof: Boolean(raw.payment_details.has_proof),
          }
        : undefined);

  return {
    ...raw,
    id: String(raw.id || ''),
    orderNumber: raw.orderNumber || raw.order_number || undefined,
    userId: raw.userId ?? raw.user_id ?? undefined,
    customer,
    items: Array.isArray(raw.items) ? raw.items.map(mapOrderItem) : [],
    totalItems: Number(raw.totalItems ?? raw.total_items ?? (Array.isArray(raw.items) ? raw.items.length : 0)),
    subTotal: Number(raw.subTotal ?? raw.subtotal ?? 0),
    discount: Number(raw.discount ?? raw.discount_amount ?? 0),
    total: Number(raw.total ?? raw.total_amount ?? 0),
    status,
    paymentId: raw.payment_id || raw.paymentId || undefined,
    paymentMethod: (raw.paymentMethod || raw.payment_method || 'COD') as Order['paymentMethod'],
    paymentStatus: normalizedPaymentStatus,
    paymentDetails,
    verifiedAt: raw.verified_at || raw.verifiedAt || undefined,
    shippingAddress: raw.shippingAddress || raw.shipping_address || '',
    shippingArea: raw.shippingArea || raw.shipping_area || '',
    deliveryStatus: (raw.deliveryStatus || raw.delivery_status || status) as Order['deliveryStatus'],
    estimatedDeliveryDate: raw.estimatedDeliveryDate ?? raw.estimated_delivery_date ?? undefined,
    deliveryFee: Number(raw.deliveryFee ?? raw.delivery_fee ?? 0),
    createdAt,
    updatedAt,
  };
}

export function mapCoupon(raw: any) {
  const validUntil = raw.validUntil ?? raw.valid_until ?? raw.expiry ?? raw.expires_at ?? null;
  return {
    ...raw,
    id: String(raw.id || ''),
    code: String(raw.code || ''),
    description: raw.description || '',
    discountType: raw.discountType || raw.discount_type || 'fixed',
    discount: Number(raw.discount ?? raw.discount_value ?? 0),
    minAmount: Number(raw.minAmount ?? raw.min_order_amount ?? 0),
    maxDiscountAmount:
      raw.maxDiscountAmount !== undefined && raw.maxDiscountAmount !== null
        ? Number(raw.maxDiscountAmount)
        : raw.max_discount_amount !== undefined && raw.max_discount_amount !== null
          ? Number(raw.max_discount_amount)
          : null,
    usageLimit: Number(raw.usageLimit ?? raw.usage_limit ?? 0),
    usedCount: Number(raw.usedCount ?? raw.used_count ?? 0),
    validFrom: raw.validFrom ?? raw.valid_from ?? null,
    validUntil,
    expiry: validUntil,
    enabled: raw.enabled === undefined ? true : Boolean(raw.enabled),
  };
}

export function mapDashboardStats(raw: any) {
  const lowStockProducts = Array.isArray(raw?.lowStockProducts)
    ? raw.lowStockProducts.map(mapProduct)
    : [];

  const salesTrend = Array.isArray(raw?.salesTrend)
    ? raw.salesTrend.map((row: any) => {
        let label = row.name || '';
        if (!label && row.order_date) {
          const d = new Date(row.order_date);
          label = !isNaN(d.getTime())
            ? d.toLocaleDateString('en-US', { weekday: 'short' })
            : String(row.order_date);
        }
        return {
          name: label,
          sales: Number(row.sales ?? row.daily_sales ?? 0),
        };
      })
    : [];

  return {
    sales: Number(raw?.sales ?? raw?.total_sales ?? 0),
    orders: Number(raw?.orders ?? raw?.total_orders ?? 0),
    products: Number(raw?.products ?? raw?.total_products ?? 0),
    customers: Number(raw?.customers ?? raw?.total_customers ?? 0),
    lowStockProducts,
    salesTrend,
  };
}
