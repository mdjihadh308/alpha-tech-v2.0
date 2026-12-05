import { z } from 'zod';

// -------------------------------------------------------------
// Catalog Validators
// -------------------------------------------------------------

const productBaseSchema = z.object({
  sku: z.string().trim().min(2).max(100),
  barcode: z.string().trim().max(100).optional().nullable(),
  slug: z.string().trim().min(2).max(191),
  name: z.string().trim().min(2).max(255),
  name_bn: z.string().trim().max(255).optional().nullable(),
  category_id: z.string().trim().min(1).max(64),
  subcategory_id: z.string().trim().max(64).optional().nullable(),
  brand_id: z.string().trim().max(64).optional().nullable(),
  short_description: z.string().trim().optional().nullable(),
  short_description_bn: z.string().trim().optional().nullable(),
  description: z.string().trim().min(5),
  description_bn: z.string().trim().optional().nullable(),
  warranty: z.string().trim().max(255).optional().nullable(),
  warranty_bn: z.string().trim().max(255).optional().nullable(),
  specs_json: z.any().optional().nullable(),
  tags_json: z.any().optional().nullable(),
  price: z.coerce.number().min(0, 'Price must be non-negative'),
  discount_price: z.coerce.number().min(0).optional().nullable(),
  original_price: z.coerce.number().min(0).optional().nullable(),
  unit: z.string().trim().default('pcs'),
  unit_bn: z.string().trim().optional().nullable(),
  primary_image_url: z.string().trim().min(1),
  primary_cloudinary_id: z.string().trim().optional().nullable(),
  images: z.array(z.string().trim().min(1)).optional(),
  stock: z.coerce.number().int().min(0).default(0),
  status: z.enum(['Active', 'Inactive', 'Out of Stock', 'Draft']).default('Active'),
  enabled: z.boolean().default(true),
  featured: z.boolean().default(false),
  flash_sale: z.boolean().default(false),
  trending: z.boolean().default(false),
  is_new: z.boolean().default(false),
  badge: z.string().trim().max(64).optional().nullable(),
});

function validateProductPricingSemantics(
  data: { price?: number; discount_price?: number | null },
  ctx: z.RefinementCtx
) {
  if (
    data.discount_price !== null &&
    data.discount_price !== undefined &&
    data.discount_price > 0 &&
    data.price !== undefined &&
    data.discount_price >= data.price
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['discount_price'],
      message: 'Discount price must be strictly less than regular price',
    });
  }
}

export const createProductSchema = productBaseSchema.superRefine(validateProductPricingSemantics);

export const updateProductSchema = productBaseSchema.partial().superRefine(validateProductPricingSemantics);

const optionalSafeImageUrl = z
  .union([z.string().trim().max(512), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  })
  .refine(
    (val) => {
      if (val === undefined || val === null) return true;
      return /^(https?:\/\/|\/uploads\/)/i.test(val);
    },
    { message: 'Image URL must start with http(s):// or /uploads/' }
  );

const optionalNullablePublicId = z
  .union([z.string().trim().max(255), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  });

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(160),
  name_bn: z.string().trim().max(160).optional().nullable(),
  slug: z.string().trim().min(2).max(160).optional(),
  image_url: optionalSafeImageUrl,
  cloudinary_public_id: optionalNullablePublicId,
  bg_color: z.string().trim().max(32).default('#FFFFFF'),
  text_color: z.string().trim().max(32).default('#0F172A'),
  display_order: z.coerce.number().int().default(0),
  enabled: z.boolean().default(true),
});

export const updateCategorySchema = createCategorySchema.partial();

export const subcategoryBrandAssignmentSchema = z.object({
  brand_id: z.string().trim().min(1).max(64),
  display_order: z.coerce.number().int().min(0).max(9999).default(0),
  enabled: z.boolean().default(true),
});

export const putSubcategoryBrandsSchema = z.object({
  brands: z.array(subcategoryBrandAssignmentSchema).max(100),
});

export const createSubcategorySchema = z.object({
  category_id: z.string().trim().min(1).max(64),
  name: z.string().trim().min(2).max(127),
  name_bn: z.string().trim().max(127).optional().nullable(),
  slug: z.string().trim().min(2).max(127).optional(),
  display_order: z.coerce.number().int().min(0).max(9999).default(0),
  enabled: z.boolean().default(true),
  brand_assignments: z.array(subcategoryBrandAssignmentSchema).max(100).optional(),
  brand_ids: z.array(z.string().trim().min(1).max(64)).max(100).optional(),
});

export const updateSubcategorySchema = createSubcategorySchema.partial();

export const createBrandSchema = z.object({
  name: z.string().trim().min(2).max(160),
  name_bn: z.string().trim().max(160).optional().nullable(),
  slug: z.string().trim().min(2).max(160).optional(),
  tagline: z.string().trim().max(255).optional().nullable(),
  tagline_bn: z.string().trim().max(255).optional().nullable(),
  category_label: z.string().trim().max(160).optional().nullable(),
  popular_item: z.string().trim().max(160).optional().nullable(),
  popular_item_bn: z.string().trim().max(160).optional().nullable(),
  logo_url: z
    .string()
    .trim()
    .min(1, 'Brand logo URL is required')
    .max(512, 'Brand logo URL cannot exceed 512 characters')
    .refine((val) => /^(https?:\/\/|\/uploads\/)/i.test(val), {
      message: 'Brand logo URL must start with http(s):// or /uploads/',
    }),
  cloudinary_public_id: optionalNullablePublicId,
  color: z.string().trim().max(32).default('#2563EB'),
  display_order: z.coerce.number().int().min(0).max(9999).default(0),
  enabled: z.boolean().default(true),
  subcategory_ids: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
});

export const updateBrandSchema = createBrandSchema.partial();

export const createUnitSchema = z.object({
  name: z.string().trim().min(1).max(64),
  name_bn: z.string().trim().max(64).optional().nullable(),
  display_order: z.coerce.number().int().default(0),
  enabled: z.boolean().default(true),
});

export const updateUnitSchema = createUnitSchema.partial();

export const updateInventorySchema = z.object({
  stock_qty: z.coerce.number().int().min(0, 'Stock cannot be negative'),
  reserved_qty: z.coerce.number().int().min(0, 'Reserved quantity cannot be negative').optional(),
  low_stock_threshold: z.coerce.number().int().min(0).default(5),
});

// -------------------------------------------------------------
// Checkout & Orders Validators
// -------------------------------------------------------------

export const checkoutItemSchema = z.object({
  product_id: z.string().trim().min(1),
  quantity: z.preprocess(
    (val) => {
      if (typeof val === 'number') return val;
      if (typeof val === 'string' && /^\d+$/.test(val.trim())) return Number(val.trim());
      return val;
    },
    z
      .number({ message: 'Quantity must be a whole number' })
      .int('Quantity must be an integer')
      .min(1, 'Quantity must be at least 1')
      .max(1000, 'Quantity cannot exceed 1000 per item')
  ),
});

export const PAYMENT_METHOD_ENUM = z.enum(['COD', 'MANUAL_BANK', 'bKash', 'Nagad', 'SSLCommerz']);
export const PAYMENT_STATUS_ENUM = z.enum([
  'PENDING',
  'PROCESSING',
  'PAID',
  'FAILED',
  'CANCELLED',
  'REFUNDED',
  'PARTIALLY_REFUNDED',
]);

export const checkoutSchema = z.object({
  items: z
    .array(checkoutItemSchema)
    .min(1, 'Order must contain at least one product item')
    .max(50, 'Order cannot contain more than 50 items'),
  delivery_area_id: z.string().trim().min(1, 'Delivery area is required'),
  shipping_name: z.string().trim().min(2, 'Recipient name is required').max(150, 'Recipient name cannot exceed 150 characters'),
  shipping_email: z.string().trim().email('Invalid email').optional().nullable().or(z.literal('')),
  shipping_phone: z
    .string()
    .trim()
    .regex(/^(\+8801|01)[3-9]\d{8}$/, 'Valid Bangladeshi phone number is required (e.g. 017XXXXXXXX or +88017XXXXXXXX)'),
  shipping_address: z.string().trim().min(5, 'Full street address is required').max(512, 'Shipping address cannot exceed 512 characters'),
  shipping_city: z.string().trim().max(100, 'City name cannot exceed 100 characters').default('Dhaka'),
  shipping_postal_code: z.string().trim().default('1205'),
  payment_method: PAYMENT_METHOD_ENUM.default('COD'),
  coupon_code: z.string().trim().max(64, 'Coupon code cannot exceed 64 characters').optional().nullable(),
  sender_number: z.string().trim().max(32).optional().nullable(),
  bank_name: z.string().trim().max(128).optional().nullable(),
  sender_account: z.string().trim().max(128).optional().nullable(),
  trx_id: z.string().trim().max(128).optional().nullable(),
  transaction_id: z.string().trim().max(128).optional().nullable(),
  idempotency_key: z.string().trim().min(4).max(128).optional().nullable(),
  amount: z.coerce.number().finite().optional().nullable(),
  defer_cart_clear: z.boolean().optional().default(false),
});

export const updateOrderStatusSchema = z.object({
  status: z.enum(['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled']).optional(),
  delivery_status: z.enum(['Pending', 'Confirmed', 'Packed', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled']).optional(),
  estimated_delivery_date: z
    .union([
      z.string().trim().refine((val) => val === '' || !Number.isNaN(Date.parse(val)), {
        message: 'Must be a valid date string',
      }).transform((val) => (val === '' ? null : val)),
      z.null(),
    ])
    .optional(),
});

export const verifyPaymentSchema = z.object({
  order_id: z.string().trim().min(1).optional(),
  trx_id: z.string().trim().max(128).optional().nullable(),
  transaction_id: z.string().trim().max(128).optional().nullable(),
  notes: z.string().trim().max(512).optional().nullable(),
  verification_mode: z.enum(['gateway', 'manual']).optional().default('gateway'),
  manual_confirmed: z.boolean().optional().default(false),
});

export const createPaymentSchema = z.object({
  order_id: z.string().trim().min(1, 'Order ID is required'),
  method: PAYMENT_METHOD_ENUM,
  amount: z.coerce.number().finite().positive('Payment amount must be greater than zero').optional().nullable(),
  sender_number: z.string().trim().max(32).optional().nullable(),
  bank_name: z.string().trim().max(128).optional().nullable(),
  sender_account: z.string().trim().max(128).optional().nullable(),
  trx_id: z.string().trim().max(128).optional().nullable(),
  transaction_id: z.string().trim().max(128).optional().nullable(),
  idempotency_key: z.string().trim().min(4).max(128).optional().nullable(),
});

export const manualProofFieldsSchema = z.object({
  sender_number: z.string().trim().max(32).optional().nullable(),
  bank_name: z.string().trim().max(128).optional().nullable(),
  sender_account: z.string().trim().max(128).optional().nullable(),
  trx_id: z.string().trim().max(128).optional().nullable(),
  transaction_id: z.string().trim().max(128).optional().nullable(),
  notes: z.string().trim().max(512).optional().nullable(),
  clear_cart: z.union([z.boolean(), z.enum(['true', 'false', '1', '0'])]).optional(),
});

export const manualReviewSchema = z.object({
  action: z.enum(['approve', 'reject']),
  reason: z.string().trim().min(3, 'Review reason is required (min 3 characters)').max(512),
  trx_id: z.string().trim().max(128).optional().nullable(),
});

export const refundPaymentSchema = z.object({
  amount: z.coerce.number().finite().positive('Refund amount must be greater than zero'),
  reason: z.string().trim().min(3, 'Refund reason is required (min 3 characters)').max(512),
  refund_reference: z.string().trim().max(128).optional().nullable(),
});

export const updatePaymentStatusSchema = z.object({
  status: PAYMENT_STATUS_ENUM,
  reason: z.string().trim().max(512).optional().nullable(),
});

export const updatePaymentMethodSchema = z
  .object({
    enabled: z.boolean().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    name_bn: z.string().trim().max(120).optional().nullable(),
    description: z.string().trim().max(512).optional().nullable(),
    instructions: z.string().trim().max(2000).optional().nullable(),
    account_details: z.record(z.string(), z.unknown()).optional().nullable(),
    display_order: z.coerce.number().int().min(0).max(500).optional(),
  })
  .strict();

export const updateUserStatusSchema = z.object({
  status: z.enum(['active', 'inactive', 'blocked']),
});

// -------------------------------------------------------------
// Coupons, Delivery Areas & CMS Validators
// -------------------------------------------------------------

const couponBaseSchema = z.object({
  code: z.string().trim().min(2).max(64),
  description: z.string().trim().max(255).optional().nullable(),
  discount_type: z.enum(['fixed', 'percent']).default('fixed'),
  discount_value: z.coerce.number().positive('Discount value must be greater than 0'),
  min_order_amount: z.coerce.number().min(0).default(0),
  max_discount_amount: z.coerce.number().positive('Max discount amount must be greater than 0').optional().nullable(),
  usage_limit: z.coerce.number().int().min(0).default(0),
  valid_from: z.string().trim().max(64).optional().nullable(),
  valid_until: z.string().trim().max(64).optional().nullable(),
  expires_at: z.string().trim().max(64).optional().nullable(),
  enabled: z.boolean().default(true),
});

function parseOptionalDate(raw: string | null | undefined): Date | null | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return 'invalid';
  return parsed;
}

function validateCouponRules(
  data: {
    discount_type?: 'fixed' | 'percent';
    discount_value?: number;
    valid_from?: string | null;
    valid_until?: string | null;
    expires_at?: string | null;
  },
  ctx: z.RefinementCtx
) {
  if (data.discount_value !== undefined) {
    if (data.discount_value <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discount_value'],
        message: 'Discount value must be greater than 0',
      });
    }
    if (data.discount_type === 'percent' && data.discount_value > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discount_value'],
        message: 'Percentage discount cannot exceed 100%',
      });
    }
  }

  const parsedFrom = parseOptionalDate(data.valid_from);
  if (parsedFrom === 'invalid') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['valid_from'],
      message: 'Invalid valid_from datetime',
    });
  }
  const parsedUntil = parseOptionalDate(data.valid_until);
  if (parsedUntil === 'invalid') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['valid_until'],
      message: 'Invalid valid_until datetime',
    });
  }
  const parsedExpires = parseOptionalDate(data.expires_at);
  if (parsedExpires === 'invalid') {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['expires_at'],
      message: 'Invalid expires_at datetime',
    });
  }

  const effectiveEnd = parsedUntil !== 'invalid' && parsedUntil !== null
    ? parsedUntil
    : parsedExpires !== 'invalid'
      ? parsedExpires
      : null;

  if (parsedFrom instanceof Date && effectiveEnd instanceof Date && parsedFrom >= effectiveEnd) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['valid_until'],
      message: 'valid_until must be strictly after valid_from',
    });
  }
}

export const createCouponSchema = couponBaseSchema.superRefine(validateCouponRules);

export const updateCouponSchema = couponBaseSchema.partial().superRefine(validateCouponRules);

export const validateCouponSchema = z.object({
  code: z.string().trim().min(1),
  subtotal: z.coerce.number().min(0),
});

export const deliveryAreaSchema = z.object({
  name: z.string().trim().min(2).max(191),
  name_bn: z.string().trim().max(191).optional().nullable(),
  shipping_charge: z.coerce.number().finite().min(0, 'Shipping charge must be 0 or greater').max(100000),
  estimated_days: z.string().trim().max(64).optional().nullable(),
  estimated_days_bn: z.string().trim().max(64).optional().nullable(),
  active: z.boolean().default(true),
});

export const updateDeliveryAreaSchema = deliveryAreaSchema.partial();

export const calculateShippingSchema = z.object({
  delivery_area_id: z.string().trim().min(1, 'Delivery area is required').max(64),
  items: z.array(checkoutItemSchema).max(50).optional(),
  subtotal: z.coerce.number().finite().min(0).optional(),
});

export const testimonialSchema = z.object({
  name: z.string().trim().min(2).max(150),
  role: z.string().trim().max(160).optional().nullable(),
  location: z.string().trim().max(160).optional().nullable(),
  avatar_url: z.string().trim().optional().nullable(),
  cloudinary_public_id: z.string().trim().optional().nullable(),
  rating: z.coerce.number().min(1).max(5).default(5),
  review_en: z.string().trim().min(5),
  review_bn: z.string().trim().optional().nullable(),
  service: z.string().trim().max(255).optional().nullable(),
  display_order: z.coerce.number().int().default(0),
  enabled: z.boolean().default(true),
});

export const updateTestimonialSchema = testimonialSchema.partial();

export const BANNER_POSITIONS = ['main_slider', 'side_top', 'side_bottom'] as const;
export type BannerPosition = (typeof BANNER_POSITIONS)[number];

function isSafeBannerImageUrl(val: string): boolean {
  if (!val || val.length > 512) return false;
  if (/[\r\n\0]/.test(val) || val.includes('..')) return false;
  if (/^\/(uploads|banners)\/[a-zA-Z0-9._/-]+$/i.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isSafeDestinationUrl(val: string): boolean {
  if (!val || val.length > 512) return false;
  if (/[\r\n\0]/.test(val)) return false;
  if (val.startsWith('//')) return false;
  if (/^#[a-zA-Z0-9_-]{1,100}$/.test(val)) return true;
  if (/^\/(?!\/)[a-zA-Z0-9\-._~:/?#[\]@!$&'()*+,;=%]*$/.test(val)) return true;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const safeBannerImageUrlSchema = z
  .string()
  .trim()
  .min(1, 'Banner image URL is required')
  .max(512, 'Banner image URL cannot exceed 512 characters')
  .refine(isSafeBannerImageUrl, {
    message: 'Banner image URL must be a valid http(s):// URL or an uploaded /uploads/ or /banners/ path',
  });

const optionalSafeDestinationUrlSchema = z
  .union([z.string().trim().max(512, 'Destination URL cannot exceed 512 characters'), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  })
  .refine(
    (val) => {
      if (val === undefined || val === null) return true;
      return isSafeDestinationUrl(val);
    },
    {
      message:
        'Destination URL must be a safe http(s):// URL, relative /path, or #section anchor (no javascript: or data: URLs)',
    }
  );

export const bannerSchema = z.object({
  title: z.string().trim().min(2, 'Banner title must be at least 2 characters').max(255),
  title_bn: z.string().trim().max(255).optional().nullable(),
  subtitle: z.string().trim().max(512).optional().nullable(),
  subtitle_bn: z.string().trim().max(512).optional().nullable(),
  badge_text: z.string().trim().max(191).optional().nullable(),
  badge_text_bn: z.string().trim().max(191).optional().nullable(),
  discount_text: z.string().trim().max(128).optional().nullable(),
  discount_text_bn: z.string().trim().max(128).optional().nullable(),
  button_text: z.string().trim().max(64).optional().nullable(),
  button_text_bn: z.string().trim().max(64).optional().nullable(),
  image_url: safeBannerImageUrlSchema,
  cloudinary_public_id: optionalNullablePublicId,
  position: z.enum(BANNER_POSITIONS).default('main_slider'),
  category_id: z
    .union([z.string().trim().max(64), z.null()])
    .optional()
    .transform((val) => (val === undefined ? undefined : val === null || val === '' ? null : val)),
  destination_url: optionalSafeDestinationUrlSchema,
  open_in_new_tab: z.boolean().default(false),
  display_order: z.coerce.number().int().min(0).max(9999).default(0),
  enabled: z.boolean().default(true),
});

export const updateBannerSchema = bannerSchema.partial();

export const addressSchema = z.object({
  label: z.string().trim().default('Home'),
  recipient_name: z.string().trim().min(2).max(150),
  phone: z.string().trim().min(10).max(32),
  street_address: z.string().trim().min(5).max(512),
  city: z.string().trim().min(2).max(120),
  postal_code: z.string().trim().min(2).max(32),
  delivery_area_id: z.string().trim().optional().nullable(),
  is_default: z.boolean().default(false),
});

export const reviewSchema = z.object({
  product_id: z.string().trim().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(200).optional().nullable(),
  comment: z.string().trim().min(5),
});

export const syncCartSchema = z.object({
  items: z.array(
    z.object({
      product_id: z.string().trim().min(1),
      quantity: z.coerce.number().int().min(1),
    })
  ),
});

// -------------------------------------------------------------
// Site Settings Allowlist & Per-Key Zod Validation (Phase 5)
// -------------------------------------------------------------

export const ALLOWED_SETTING_KEYS = [
  'global',
  'logo_settings',
  'whatsapp_settings',
  'repair_services',
] as const;

export type AllowedSettingKey = (typeof ALLOWED_SETTING_KEYS)[number];

export const SENSITIVE_SETTING_KEY_PATTERN =
  /(secret|api[_-]?key|token|password|credential|merchant|private[_-]?key|client[_-]?secret|app[_-]?secret|store[_-]?id|store[_-]?password|webhook[_-]?secret|signature|jwt)/i;

const safeSettingUrlSchema = z
  .string()
  .trim()
  .max(512, 'URL cannot exceed 512 characters')
  .refine(
    (val) => val === '' || !val.toLowerCase().startsWith('data:'),
    'Inline data URLs are not allowed in settings; upload to Cloudinary instead'
  );

function checkNoSensitiveSettingFields(
  value: unknown,
  ctx: z.RefinementCtx,
  currentPath: (string | number)[] = []
): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, idx) => checkNoSensitiveSettingFields(item, ctx, [...currentPath, idx]));
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_SETTING_KEY_PATTERN.test(k)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...currentPath, k],
        message: `Protected sensitive setting field "${k}" cannot be stored via settings endpoints`,
      });
    }
    checkNoSensitiveSettingFields(v, ctx, [...currentPath, k]);
  }
}

const navActionSchema = z.enum([
  'home',
  'all-products',
  'categories-dropdown',
  'all-categories',
  'daily-deals',
  'new-arrivals',
  'flash-sale',
  'scroll-brands',
  'about-us',
  'contact-us',
]);

const navMenuItemSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    label: z.string().trim().min(1).max(100),
    label_bn: z.string().trim().max(120).optional().default(''),
    action: navActionSchema,
    icon: z.string().trim().max(64).optional(),
    enabled: z.boolean(),
    order: z.coerce.number().int().min(0).max(500),
  })
  .strict();


const trustPillarSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    icon: z.string().trim().min(1).max(64),
    title: z.string().trim().min(1).max(160),
    title_bn: z.string().trim().max(200).optional(),
    desc: z.string().trim().max(1000),
    desc_bn: z.string().trim().max(1000).optional(),
  })
  .strict();

const policyDocSchema = z
  .object({
    title: z.string().trim().max(160),
    title_bn: z.string().trim().max(200).optional(),
    body: z.string().trim().max(5000),
    body_bn: z.string().trim().max(5000).optional(),
  })
  .strict();

const repairServiceItemSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    name: z.string().trim().min(1).max(180),
    name_bn: z.string().trim().max(220).optional(),
    description: z.string().trim().max(2000),
    description_bn: z.string().trim().max(2000).optional(),
    image: safeSettingUrlSchema.optional(),
    icon: z.string().trim().max(64).optional(),
    estimatedTime: z.string().trim().max(100).optional(),
    estimatedTime_bn: z.string().trim().max(120).optional(),
    badge: z.string().trim().max(64).optional(),
    badgeColor: z.string().trim().max(32).optional(),
    startingPrice: z.coerce.number().min(0).optional(),
  })
  .strict();

export const globalSettingsSchema = z
  .object({
    id: z.string().trim().max(64).optional(),
    siteName: z.string().trim().min(1).max(160).optional(),
    siteName_bn: z.string().trim().max(160).optional(),
    company_name: z.string().trim().max(160).optional(),
    subtitle: z.string().trim().max(255).optional(),
    subtitle_bn: z.string().trim().max(255).optional(),
    address: z.string().trim().max(512).optional(),
    address_bn: z.string().trim().max(512).optional(),
    officeAddress: z.string().trim().max(512).optional(),
    topBarAddress: z.string().trim().max(255).optional(),
    topBarAddress_bn: z.string().trim().max(255).optional(),
    phone: z.string().trim().max(64).optional(),
    email: z.string().trim().max(191).optional(),
    bkashNumber: z.string().trim().max(64).optional(),
    nagadNumber: z.string().trim().max(64).optional(),
    free_delivery_min_amount: z.coerce.number().min(0).max(10000000).optional(),
    cod_enabled: z.boolean().optional(),
    bkash_enabled: z.boolean().optional(),
    nagad_enabled: z.boolean().optional(),
    topBar: z
      .object({
        freeShippingLimit: z.coerce.number().min(0).max(10000000).optional(),
        phone: z.string().trim().max(64).optional(),
        whatsapp: z.string().trim().max(64).optional(),
        bkashNumber: z.string().trim().max(64).optional(),
        nagadNumber: z.string().trim().max(64).optional(),
        trackOrderUrl: z.string().trim().max(255).optional(),
      })
      .strict()
      .optional(),
    navigation: z
      .object({
        items: z.array(navMenuItemSchema).max(30),
        categorySettings: z
          .record(
            z.string().trim().min(1).max(64),
            z
              .object({
                showInNav: z.boolean().optional(),
                icon: z.string().trim().max(64).optional(),
              })
              .strict()
          )
          .optional(),
      })
      .strict()
      .optional(),
    flashDealsConfig: z
      .object({
        enabled: z.boolean().optional(),
        badgeText: z.string().trim().max(160).optional(),
        badgeText_bn: z.string().trim().max(200).optional(),
        liveBadge: z.string().trim().max(32).optional(),
        title: z.string().trim().max(160).optional(),
        title_bn: z.string().trim().max(200).optional(),
        endTimestamp: z.string().trim().max(64).optional(),
        fallbackHours: z.coerce.number().min(0).max(720).optional(),
      })
      .strict()
      .optional(),
    testimonialsConfig: z
      .object({
        enabled: z.boolean().optional(),
        badgeText: z.string().trim().max(160).optional(),
        badgeText_bn: z.string().trim().max(200).optional(),
        title: z.string().trim().max(200).optional(),
        title_bn: z.string().trim().max(240).optional(),
        subtitle: z.string().trim().max(512).optional(),
        subtitle_bn: z.string().trim().max(512).optional(),
        aggregateScore: z.string().trim().max(32).optional(),
        totalReviewsLabel: z.string().trim().max(64).optional(),
        totalReviewsLabel_bn: z.string().trim().max(64).optional(),
      })
      .strict()
      .optional(),
    whatsappBanner: z
      .object({
        enabled: z.boolean().optional(),
        badgeText: z.string().trim().max(160).optional(),
        badgeText_bn: z.string().trim().max(200).optional(),
        title: z.string().trim().max(255).optional(),
        title_bn: z.string().trim().max(300).optional(),
        description: z.string().trim().max(1000).optional(),
        description_bn: z.string().trim().max(1000).optional(),
        phone: z.string().trim().max(64).optional(),
        buttonText: z.string().trim().max(120).optional(),
        buttonText_bn: z.string().trim().max(160).optional(),
      })
      .strict()
      .optional(),
    whyChooseUs: z.array(trustPillarSchema).max(16).optional(),
    aboutPage: z
      .object({
        badgeText: z.string().trim().max(160).optional(),
        badgeText_bn: z.string().trim().max(200).optional(),
        heroTitle: z.string().trim().max(255).optional(),
        heroTitle_bn: z.string().trim().max(300).optional(),
        heroSubtitle: z.string().trim().max(1000).optional(),
        heroSubtitle_bn: z.string().trim().max(1000).optional(),
        ctaText: z.string().trim().max(160).optional(),
        ctaText_bn: z.string().trim().max(200).optional(),
        storyBadge: z.string().trim().max(160).optional(),
        storyBadge_bn: z.string().trim().max(200).optional(),
        storyTitle: z.string().trim().max(255).optional(),
        storyTitle_bn: z.string().trim().max(300).optional(),
        storyPara1: z.string().trim().max(4000).optional(),
        storyPara1_bn: z.string().trim().max(4000).optional(),
        storyPara2: z.string().trim().max(4000).optional(),
        storyPara2_bn: z.string().trim().max(4000).optional(),
        pillars: z.array(trustPillarSchema).max(12).optional(),
      })
      .strict()
      .optional(),
    aboutUsContent: z
      .union([
        z.string().trim().max(8000),
        z
          .object({
            en: z.string().trim().max(8000).optional(),
            bn: z.string().trim().max(8000).optional(),
            mission: z.string().trim().max(4000).optional(),
          })
          .strict(),
      ])
      .optional(),
    contactPage: z
      .object({
        badgeText: z.string().trim().max(160).optional(),
        badgeText_bn: z.string().trim().max(200).optional(),
        heroTitle: z.string().trim().max(255).optional(),
        heroTitle_bn: z.string().trim().max(300).optional(),
        heroSubtitle: z.string().trim().max(1000).optional(),
        heroSubtitle_bn: z.string().trim().max(1000).optional(),
        addressTitle: z.string().trim().max(200).optional(),
        addressTitle_bn: z.string().trim().max(240).optional(),
        addressNote: z.string().trim().max(255).optional(),
        addressNote_bn: z.string().trim().max(255).optional(),
        salesPhone: z.string().trim().max(64).optional(),
        salesLabel: z.string().trim().max(100).optional(),
        labPhone: z.string().trim().max(64).optional(),
        labLabel: z.string().trim().max(100).optional(),
        carePhone: z.string().trim().max(64).optional(),
        careLabel: z.string().trim().max(100).optional(),
        whatsappPhone: z.string().trim().max(64).optional(),
        hoursMain: z.string().trim().max(120).optional(),
        hoursMain_bn: z.string().trim().max(160).optional(),
        hoursNote: z.string().trim().max(255).optional(),
        hoursNote_bn: z.string().trim().max(255).optional(),
      })
      .strict()
      .optional(),
    filterFeatures: z.array(z.string().trim().max(80)).max(30).optional(),
    footer: z
      .object({
        description: z.string().trim().max(1000).optional(),
        description_bn: z.string().trim().max(1000).optional(),
        phone: z.string().trim().max(128).optional(),
        email: z.string().trim().max(191).optional(),
        copyrightText: z.string().trim().max(255).optional(),
        socials: z
          .object({
            facebook: z.string().trim().max(512).optional(),
            youtube: z.string().trim().max(512).optional(),
            twitter: z.string().trim().max(512).optional(),
            instagram: z.string().trim().max(512).optional(),
          })
          .strict()
          .optional(),
        policies: z
          .object({
            privacy: policyDocSchema.optional(),
            terms: policyDocSchema.optional(),
            warranty: policyDocSchema.optional(),
          })
          .strict()
          .optional(),
      })
      .strict()
      .optional(),
    paymentSettings: z
      .object({
        bkashEnabled: z.boolean().optional(),
        bkashNumber: z.string().trim().max(64).optional(),
        bkashType: z.string().trim().max(80).optional(),
        bkashAccountType: z.string().trim().max(80).optional(),
        bkashInstructions: z.string().trim().max(1000).optional(),
        nagadEnabled: z.boolean().optional(),
        nagadNumber: z.string().trim().max(64).optional(),
        nagadType: z.string().trim().max(80).optional(),
        nagadAccountType: z.string().trim().max(80).optional(),
        nagadInstructions: z.string().trim().max(1000).optional(),
        codEnabled: z.boolean().optional(),
        codMaxAmount: z.coerce.number().min(0).max(10000000).optional(),
        defaultDeliveryFee: z.coerce.number().min(0).max(100000).optional(),
        freeShippingLimit: z.coerce.number().min(0).max(10000000).optional(),
        updatedAt: z.string().trim().max(64).optional(),
      })
      .strict()
      .optional(),
    openingNotice: z
      .object({
        enabled: z.boolean().optional(),
        title: z.string().trim().max(200).optional().nullable(),
        title_bn: z.string().trim().max(200).optional().nullable(),
        description: z.string().trim().max(1000).optional().nullable(),
        description_bn: z.string().trim().max(1000).optional().nullable(),
        buttonText: z.string().trim().max(100).optional().nullable(),
        buttonText_bn: z.string().trim().max(100).optional().nullable(),
        image: safeSettingUrlSchema.optional().nullable(),
        badge: z.string().trim().max(100).optional().nullable(),
      })
      .strict()
      .optional(),
    repairServices: z.array(repairServiceItemSchema).max(30).optional(),
    repair_services: z.array(repairServiceItemSchema).max(30).optional(),
    updated_at: z.string().trim().max(64).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    checkNoSensitiveSettingFields(data, ctx);
  });

export const logoSettingsSchema = z
  .object({
    id: z.string().trim().max(64).optional(),
    site_name: z.string().trim().min(1, 'Site name is required').max(160),
    logo_url: safeSettingUrlSchema.optional().default(''),
    mobile_logo_url: safeSettingUrlSchema.optional().default(''),
    favicon_url: safeSettingUrlSchema.optional().default('/favicon.jpg'),
    phone_number: z.string().trim().max(128).optional().default(''),
    office_address: z.string().trim().max(512).optional().default(''),
    support_email: z.string().trim().email('Invalid support email').max(191).optional().or(z.literal('')),
    address: z.string().trim().max(512).optional(),
    phone: z.string().trim().max(128).optional(),
    email: z.string().trim().email('Invalid email').max(191).optional().or(z.literal('')),
    bkash_number: z.string().trim().max(64).optional().default(''),
    nagad_number: z.string().trim().max(64).optional().default(''),
    logo_status: z.enum(['enabled', 'disabled']).optional().default('enabled'),
    logoVersion: z.coerce.number().int().min(0).optional(),
    updated_at: z.string().trim().max(64).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    checkNoSensitiveSettingFields(data, ctx);
  });

export const whatsappSettingsSchema = z
  .object({
    id: z.string().trim().max(64).optional(),
    whatsapp_number: z.string().trim().min(6, 'WhatsApp number is required').max(32),
    phone_number: z.string().trim().max(32).optional(),
    default_message: z.string().trim().max(512).optional().default(''),
    tooltip_text: z.string().trim().max(255).optional().default(''),
    button_status: z.boolean().optional().default(true),
    enabled: z.boolean().optional(),
    button_position: z.enum(['bottom-right', 'bottom-left']).optional().default('bottom-right'),
    updated_at: z.string().trim().max(64).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    checkNoSensitiveSettingFields(data, ctx);
  });

export const repairServicesSettingsSchema = z
  .object({
    items: z.array(repairServiceItemSchema).max(30).optional(),
    enabled: z.boolean().optional(),
    lab_title: z.string().trim().max(255).optional(),
    services: z.array(z.string().trim().max(255)).max(30).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    checkNoSensitiveSettingFields(data, ctx);
  });

const SETTINGS_SCHEMA_BY_KEY: Record<AllowedSettingKey, z.ZodTypeAny> = {
  global: globalSettingsSchema,
  logo_settings: logoSettingsSchema,
  whatsapp_settings: whatsappSettingsSchema,
  repair_services: repairServicesSettingsSchema,
};

export function isAllowedSettingKey(key: string): key is AllowedSettingKey {
  return (ALLOWED_SETTING_KEYS as readonly string[]).includes(key);
}

export function validateSettingConfigForKey(
  rawKey: string,
  rawConfig: unknown
):
  | { success: true; settingKey: AllowedSettingKey; config: Record<string, unknown> }
  | { success: false; code: 'INVALID_SETTING_KEY' | 'INVALID_SETTINGS_PAYLOAD'; message: string; details?: unknown } {
  const key = rawKey.trim();
  if (!isAllowedSettingKey(key)) {
    return {
      success: false,
      code: 'INVALID_SETTING_KEY',
      message: `Unknown setting key "${key}". Allowed keys: ${ALLOWED_SETTING_KEYS.join(', ')}`,
    };
  }

  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return {
      success: false,
      code: 'INVALID_SETTINGS_PAYLOAD',
      message: 'Settings config must be a JSON object',
    };
  }

  // Explicitly pre-check sensitive keys anywhere in raw payload so protected fields yield a clear message even with .strict()
  for (const issuePath of findSensitivePaths(rawConfig)) {
    return {
      success: false,
      code: 'INVALID_SETTINGS_PAYLOAD',
      message: `Protected setting field "${issuePath}" cannot be modified via public/settings API`,
    };
  }

  const schema = SETTINGS_SCHEMA_BY_KEY[key];
  const parsed = schema.safeParse(rawConfig);
  if (!parsed.success) {
    return {
      success: false,
      code: 'INVALID_SETTINGS_PAYLOAD',
      message: parsed.error.issues[0]?.message || `Invalid configuration for setting "${key}"`,
      details: parsed.error.flatten(),
    };
  }

  return {
    success: true,
    settingKey: key,
    config: parsed.data as Record<string, unknown>,
  };
}

function findSensitivePaths(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object') return [];
  if (Array.isArray(value)) {
    return value.flatMap((v, idx) => findSensitivePaths(v, `${prefix}[${idx}]`));
  }
  const hits: string[] = [];
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (SENSITIVE_SETTING_KEY_PATTERN.test(k)) {
      hits.push(path);
    }
    hits.push(...findSensitivePaths(v, path));
  }
  return hits;
}

export const siteSettingsSchema = z.object({
  setting_key: z.enum(ALLOWED_SETTING_KEYS),
  config: z.record(z.string(), z.unknown()),
});
