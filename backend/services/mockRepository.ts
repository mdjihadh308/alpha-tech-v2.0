import crypto from 'node:crypto';
import {
  SEED_CATEGORIES,
  SEED_BRANDS,
  SEED_PRODUCTS,
  SEED_TESTIMONIALS,
  SEED_HERO_SLIDES,
  SEED_DELIVERY_AREAS,
  SEED_UNITS,
  SEED_COUPONS,
  SEED_SITE_SETTINGS,
  SEED_PAYMENT_METHODS,
  SEED_SUBCATEGORY_BRANDS,
  slugify,
} from '../../database/seedData.ts';

/**
 * Resilient In-Memory Repository mirroring database/schema.sql.
 * Used for local offline development when MySQL Server is not installed on the workstation.
 */
export class MockRepository {
  products: any[] = [];
  inventory: Record<string, { stock_qty: number; low_stock_threshold: number }> = {};
  categories: any[] = [];
  subcategories: any[] = [];
  brands: any[] = [];
  subcategoryBrands: { subcategory_id: string; brand_id: string; display_order: number; enabled: boolean }[] = [];
  deliveryAreas: any[] = [];
  coupons: any[] = [];
  measurementUnits: any[] = [];
  banners: any[] = [];
  testimonials: any[] = [];
  siteSettings: Record<string, any> = {};
  paymentMethods: any[] = [];
  orders: any[] = [];
  orderItems: any[] = [];
  payments: any[] = [];
  paymentTransactions: any[] = [];
  paymentRefunds: any[] = [];
  paymentWebhooks: any[] = [];
  paymentAuditLogs: any[] = [];
  addresses: any[] = [];
  reviews: any[] = [];
  users: any[] = [];
  carts: Record<string, { product_id: string; quantity: number }[]> = {};
  wishlists: Record<string, string[]> = {};

  constructor() {
    this.reset();
  }

  reset() {
    this.categories = SEED_CATEGORIES.map((c) => ({
      ...c,
      image_url: c.image,
      item_count: c.itemCount,
      display_order: c.order,
      bg_color: c.bgColor,
      text_color: c.textColor,
    }));

    this.subcategories = [];
    SEED_CATEGORIES.forEach((c) => {
      c.subcategories.forEach((sub, idx) => {
        this.subcategories.push({
          id: `sub-${c.id}-${idx}`,
          category_id: c.id,
          name: sub,
          slug: slugify(sub),
          display_order: idx + 1,
          enabled: true,
        });
      });
    });

    this.brands = SEED_BRANDS.map((b) => ({
      ...b,
      logo_url: b.logo,
      display_order: b.order,
      popular_item: b.popularItem,
      category_label: b.category,
    }));

    this.subcategoryBrands = [];
    const catBySlug = new Map(this.categories.map((c) => [String(c.slug).toLowerCase(), c]));
    const brandBySlug = new Map(this.brands.map((b) => [String(b.slug).toLowerCase(), b]));
    for (const mapping of SEED_SUBCATEGORY_BRANDS) {
      const cat = catBySlug.get(mapping.categorySlug.toLowerCase());
      if (!cat) continue;
      const sub = this.subcategories.find(
        (s) =>
          s.category_id === cat.id &&
          (String(s.name).toLowerCase() === mapping.subcategoryName.toLowerCase() ||
            String(s.slug).toLowerCase() === slugify(mapping.subcategoryName))
      );
      if (!sub) continue;
      mapping.brandSlugs.forEach((bSlug, idx) => {
        const br = brandBySlug.get(bSlug.toLowerCase());
        if (br) {
          this.subcategoryBrands.push({
            subcategory_id: String(sub.id),
            brand_id: String(br.id),
            display_order: idx + 1,
            enabled: true,
          });
        }
      });
    }

    this.products = SEED_PRODUCTS.map((p) => {
      const prodId = p.id;
      this.inventory[prodId] = {
        stock_qty: p.stock ?? 15,
        low_stock_threshold: 5,
      };
      return {
        ...p,
        category_id: p.category,
        brand_id: p.brand,
        primary_image_url: p.image,
        rating: p.rating || 5.0,
        reviews_count: p.reviewsCount || 0,
        status: p.stock > 0 ? 'Active' : 'Out of Stock',
        enabled: true,
        created_at: new Date().toISOString(),
      };
    });

    this.deliveryAreas = SEED_DELIVERY_AREAS.map((d) => ({
      ...d,
      shipping_charge: d.shippingCharge,
      estimated_days: d.estimatedDays,
      estimated_days_bn: d.estimatedDays_bn,
      active: d.active ?? true,
    }));

    this.measurementUnits = [...SEED_UNITS];
    this.coupons = SEED_COUPONS.map((c) => ({
      id: c.id,
      code: c.code,
      description: c.description,
      discount_type: c.discountType,
      discount_value: c.discountValue,
      min_order_amount: c.minAmount,
      max_discount_amount: c.maxDiscountAmount ?? null,
      usage_limit: c.usageLimit,
      used_count: 0,
      valid_from: c.validFrom ?? null,
      valid_until: c.validUntil ?? c.expiry ?? null,
      expires_at: c.expiry ?? c.validUntil ?? null,
      enabled: c.enabled ?? true,
    }));
    this.banners = [...SEED_HERO_SLIDES];
    this.testimonials = [...SEED_TESTIMONIALS];
    this.siteSettings = {
      global: structuredClone(SEED_SITE_SETTINGS.global),
      logo_settings: structuredClone(SEED_SITE_SETTINGS.logo_settings),
      whatsapp_settings: structuredClone(SEED_SITE_SETTINGS.whatsapp_settings),
      repair_services: structuredClone(SEED_SITE_SETTINGS.repair_services),
    };

    this.paymentMethods = SEED_PAYMENT_METHODS.map((pm) => ({
      code: pm.code,
      name: pm.name,
      name_bn: pm.name_bn,
      description: pm.description,
      enabled: pm.enabled ? 1 : 0,
      mode: pm.mode,
      instructions: pm.instructions,
      account_details_json: structuredClone(pm.accountDetails),
      display_order: pm.displayOrder,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));

    // Pre-populate demo orders for dashboard
    this.orders = [
      {
        id: 'ord-1001',
        order_number: 'AT-908123',
        user_id: 'usr_demo_customer',
        shipping_name: 'Tanvir Hossain',
        shipping_email: 'tanvir@alphatech.com.bd',
        shipping_phone: '01712345678',
        shipping_address: 'House 14, Road 5, Dhanmondi',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1205',
        shipping_area: 'Dhaka City',
        subtotal: 75500,
        discount_amount: 0,
        delivery_fee: 60,
        total: 75560,
        status: 'Delivered',
        delivery_status: 'Delivered',
        payment_method: 'bKash',
        payment_status: 'PAID',
        created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 'ord-1002',
        order_number: 'AT-908124',
        user_id: 'usr_demo_customer',
        shipping_name: 'Tanvir Hossain',
        shipping_email: 'tanvir@alphatech.com.bd',
        shipping_phone: '01712345678',
        shipping_address: 'House 14, Road 5, Dhanmondi',
        shipping_city: 'Dhaka',
        shipping_postal_code: '1205',
        shipping_area: 'Dhaka City',
        subtotal: 120000,
        discount_amount: 2000,
        delivery_fee: 0,
        total: 118000,
        status: 'Processing',
        delivery_status: 'Confirmed',
        payment_method: 'COD',
        payment_status: 'PENDING',
        created_at: new Date().toISOString(),
      },
    ];

    this.orderItems = [
      {
        id: 'item-1',
        order_id: 'ord-1001',
        product_id: 'prod-rtx-4070-super',
        product_name: 'NVIDIA GeForce RTX 4070 Super',
        unit_price: 75500,
        quantity: 1,
        line_total: 75500,
      },
      {
        id: 'item-2',
        order_id: 'ord-1002',
        product_id: 'prod-i7-14700k',
        product_name: 'Intel Core i7-14700K 14th Gen',
        unit_price: 46500,
        quantity: 1,
        line_total: 46500,
      },
    ];

    this.payments = [
      {
        id: 'pay-demo-1001',
        order_id: 'ord-1001',
        method: 'bKash',
        status: 'PAID',
        amount: 75560,
        refunded_amount: 0,
        currency: 'BDT',
        provider: 'bKash',
        gateway_connected: 0,
        sender_number: '01712345678',
        trx_id: 'BKS908123X',
        transaction_id: 'BKS908123X',
        verified_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
        notes: 'Confirmed manually by admin',
        created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
        updated_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      },
      {
        id: 'pay-demo-1002',
        order_id: 'ord-1002',
        method: 'COD',
        status: 'PENDING',
        amount: 118000,
        refunded_amount: 0,
        currency: 'BDT',
        provider: 'COD',
        gateway_connected: 0,
        notes: 'Cash on delivery pending collection',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    this.paymentTransactions = [];
    this.paymentRefunds = [];
    this.paymentWebhooks = [];
    this.paymentAuditLogs = [];
  }
}

export const mockRepo = new MockRepository();
