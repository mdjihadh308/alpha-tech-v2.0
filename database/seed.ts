import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { getDbPool, testDbConnection, withTransaction, closeDbPool } from '../backend/config/db.ts';
import { env, validateAdminSeedCredentials } from '../backend/config/env.ts';
import {
  SEED_ROLES,
  SEED_CATEGORIES,
  SEED_BRANDS,
  SEED_PRODUCTS,
  SEED_TESTIMONIALS,
  SEED_HERO_SLIDES,
  SEED_DELIVERY_AREAS,
  SEED_UNITS,
  SEED_COUPONS,
  SEED_SITE_SETTINGS,
  SEED_DEMO_CUSTOMERS,
  SEED_DEMO_ADDRESSES,
  SEED_DEMO_ORDERS,
  SEED_DEMO_REVIEWS,
  SEED_DEMO_CART_ITEMS,
  SEED_DEMO_WISHLIST_ITEMS,
  SEED_PAYMENT_METHODS,
  SEED_SUBCATEGORY_BRANDS,
  slugify,
} from './seedData.ts';

export interface MysqlSeedReport {
  rolesInserted: number;
  adminSeeded: boolean;
  adminSkippedReason?: string;
  categoriesInserted: number;
  subcategoriesInserted: number;
  brandsInserted: number;
  subcategoryBrandsInserted: number;
  productsInserted: number;
  productImagesInserted: number;
  inventoryInserted: number;
  testimonialsInserted: number;
  bannersInserted: number;
  deliveryAreasInserted: number;
  unitsInserted: number;
  couponsInserted: number;
  siteSettingsInserted: number;
  paymentMethodsInserted: number;
  customersInserted: number;
  addressesInserted: number;
  ordersInserted: number;
  orderItemsInserted: number;
  paymentsInserted: number;
  reviewsInserted: number;
  cartsInserted: number;
  cartItemsInserted: number;
  wishlistsInserted: number;
  wishlistItemsInserted: number;
}

/**
 * Idempotent MySQL seed routine.
 * - Checks row existence before plain INSERT (no INSERT IGNORE) so genuine SQL/constraint
 *   errors fail loudly and roll back the entire transaction.
 * - Preserves all existing Admin edits.
 * - Backfills missing inventory and product_images records for existing products.
 * - Never hardcodes a production admin password and rejects placeholder passwords.
 */
export async function runMysqlSeed(): Promise<MysqlSeedReport> {
  if (Boolean(env.ADMIN_INITIAL_EMAIL) !== Boolean(env.ADMIN_INITIAL_PASSWORD)) {
    throw new Error(
      'Both ADMIN_INITIAL_EMAIL and ADMIN_INITIAL_PASSWORD must be provided together when seeding an admin user.'
    );
  }

  if (env.ADMIN_INITIAL_EMAIL && env.ADMIN_INITIAL_PASSWORD) {
    validateAdminSeedCredentials(env.ADMIN_INITIAL_EMAIL, env.ADMIN_INITIAL_PASSWORD);
  }

  const connCheck = await testDbConnection();
  if (!connCheck.ok) {
    throw new Error(`Cannot seed MySQL database: ${connCheck.error}`);
  }

  getDbPool();

  return withTransaction(async (conn: PoolConnection) => {
    const report: MysqlSeedReport = {
      rolesInserted: 0,
      adminSeeded: false,
      categoriesInserted: 0,
      subcategoriesInserted: 0,
      brandsInserted: 0,
      subcategoryBrandsInserted: 0,
      productsInserted: 0,
      productImagesInserted: 0,
      inventoryInserted: 0,
      testimonialsInserted: 0,
      bannersInserted: 0,
      deliveryAreasInserted: 0,
      unitsInserted: 0,
      couponsInserted: 0,
      siteSettingsInserted: 0,
      paymentMethodsInserted: 0,
      customersInserted: 0,
      addressesInserted: 0,
      ordersInserted: 0,
      orderItemsInserted: 0,
      paymentsInserted: 0,
      reviewsInserted: 0,
      cartsInserted: 0,
      cartItemsInserted: 0,
      wishlistsInserted: 0,
      wishlistItemsInserted: 0,
    };

    // 1. Seed RBAC Roles (customer, admin, super_admin)
    for (const role of SEED_ROLES) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM roles WHERE id = ? OR name = ? LIMIT 1`,
        [role.id, role.name]
      );
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO roles (id, name, description) VALUES (?, ?, ?)`,
          [role.id, role.name, role.description]
        );
        report.rolesInserted++;
      }
    }

    // 2. Seed Initial Super Admin Account strictly from validated Environment Variables
    if (env.ADMIN_INITIAL_EMAIL && env.ADMIN_INITIAL_PASSWORD) {
      const normalizedEmail = env.ADMIN_INITIAL_EMAIL.toLowerCase();
      const [existingSuperAdmins] = await conn.execute<RowDataPacket[]>(
        `SELECT u.id, u.email, u.status
         FROM users u
         JOIN user_roles ur ON u.id = ur.user_id
         JOIN roles r ON ur.role_id = r.id
         WHERE r.name = 'super_admin'
         LIMIT 1`
      );

      if (existingSuperAdmins.length > 0) {
        const existingEmail = String(existingSuperAdmins[0].email || '').toLowerCase();
        report.adminSkippedReason =
          existingEmail === normalizedEmail
            ? 'Initial Super Admin account already exists'
            : 'A Super Admin account already exists (duplicate bootstrap prevented)';
      } else {
        const [existingUsers] = await conn.execute<RowDataPacket[]>(
          `SELECT id, status FROM users WHERE email = ? LIMIT 1`,
          [normalizedEmail]
        );

        if (existingUsers.length > 0) {
          const existingStatus = String(existingUsers[0].status || 'active');
          report.adminSkippedReason =
            existingStatus !== 'active'
              ? `Account email already exists (current status: ${existingStatus})`
              : 'Account email already exists';
        } else {
          const adminUserId = `usr_${crypto.randomUUID()}`;
          const passwordHash = await bcrypt.hash(env.ADMIN_INITIAL_PASSWORD, 12);
          await conn.execute(
            `INSERT INTO users (id, name, email, password_hash, provider, status, email_verified)
             VALUES (?, ?, ?, ?, 'local', 'active', 1)`,
            [adminUserId, env.ADMIN_INITIAL_NAME, normalizedEmail, passwordHash]
          );
          await conn.execute(
            `INSERT INTO user_roles (user_id, role_id, assigned_by) VALUES (?, 'role-super-admin', ?)`,
            [adminUserId, adminUserId]
          );
          report.adminSeeded = true;
        }
      }
    } else {
      report.adminSkippedReason =
        'ADMIN_INITIAL_EMAIL or ADMIN_INITIAL_PASSWORD not provided in environment';
    }

    // 3. Seed Categories & Nested Subcategories
    const categoryIdByName = new Map<string, string>();
    const subcategoryIdByKey = new Map<string, string>();

    for (const cat of SEED_CATEGORIES) {
      const [existingCat] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM categories WHERE id = ? OR slug = ? OR name = ? LIMIT 1`,
        [cat.id, cat.slug, cat.name]
      );

      let resolvedCatId = cat.id;
      if (existingCat.length === 0) {
        await conn.execute(
          `INSERT INTO categories
           (id, slug, name, name_bn, image_url, bg_color, text_color, item_count, display_order, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cat.id,
            cat.slug,
            cat.name,
            cat.name_bn,
            cat.image,
            cat.bgColor,
            cat.textColor,
            cat.itemCount,
            cat.order,
            cat.enabled ? 1 : 0,
          ]
        );
        report.categoriesInserted++;
      } else {
        resolvedCatId = String(existingCat[0].id);
      }

      categoryIdByName.set(cat.name.toLowerCase(), resolvedCatId);

      for (let i = 0; i < cat.subcategories.length; i++) {
        const subName = cat.subcategories[i].slice(0, 127);
        const subSlug = slugify(subName).slice(0, 127);
        const subId = `sub-${cat.slug}-${subSlug}`.slice(0, 64);

        const [existingSub] = await conn.execute<RowDataPacket[]>(
          `SELECT id FROM subcategories
           WHERE id = ? OR (category_id = ? AND (slug = ? OR name = ?))
           LIMIT 1`,
          [subId, resolvedCatId, subSlug, subName]
        );

        let resolvedSubId = subId;
        if (existingSub.length === 0) {
          await conn.execute(
            `INSERT INTO subcategories
             (id, category_id, slug, name, display_order, enabled)
             VALUES (?, ?, ?, ?, ?, 1)`,
            [subId, resolvedCatId, subSlug, subName, i + 1]
          );
          report.subcategoriesInserted++;
        } else {
          resolvedSubId = String(existingSub[0].id);
        }

        subcategoryIdByKey.set(`${cat.name.toLowerCase()}::${subName.toLowerCase()}`, resolvedSubId);
      }
    }

    // 4. Seed Brands
    const brandIdByName = new Map<string, string>();
    const brandIdBySlug = new Map<string, string>();
    for (const brand of SEED_BRANDS) {
      const [existingBrand] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM brands WHERE id = ? OR slug = ? OR name = ? LIMIT 1`,
        [brand.id, brand.slug, brand.name]
      );

      let resolvedBrandId = brand.id;
      if (existingBrand.length === 0) {
        await conn.execute(
          `INSERT INTO brands
           (id, slug, name, name_bn, tagline, tagline_bn, category_label, popular_item, popular_item_bn, logo_url, color, display_order, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            brand.id,
            brand.slug,
            brand.name,
            brand.name_bn || null,
            brand.tagline || null,
            brand.tagline_bn || null,
            brand.category || null,
            brand.popularItem || null,
            brand.popularItem_bn || null,
            brand.logo,
            brand.color || '#2563EB',
            brand.order,
            brand.enabled ? 1 : 0,
          ]
        );
        report.brandsInserted++;
      } else {
        resolvedBrandId = String(existingBrand[0].id);
      }

      brandIdByName.set(brand.name.toLowerCase(), resolvedBrandId);
      brandIdBySlug.set(brand.slug.toLowerCase(), resolvedBrandId);
    }

    // 4b. Seed Subcategory -> Brand associations (3-level navigation hierarchy)
    const categoryNameBySlug = new Map(SEED_CATEGORIES.map((c) => [c.slug.toLowerCase(), c.name.toLowerCase()]));
    for (const mapping of SEED_SUBCATEGORY_BRANDS) {
      const catName = categoryNameBySlug.get(mapping.categorySlug.toLowerCase());
      if (!catName) continue;
      const subId = subcategoryIdByKey.get(`${catName}::${mapping.subcategoryName.toLowerCase()}`);
      if (!subId) continue;
      for (let i = 0; i < mapping.brandSlugs.length; i++) {
        const brandId = brandIdBySlug.get(mapping.brandSlugs[i].toLowerCase());
        if (!brandId) continue;
        const [existingLink] = await conn.execute<RowDataPacket[]>(
          `SELECT subcategory_id FROM subcategory_brands WHERE subcategory_id = ? AND brand_id = ? LIMIT 1`,
          [subId, brandId]
        );
        if (existingLink.length === 0) {
          await conn.execute(
            `INSERT INTO subcategory_brands (subcategory_id, brand_id, display_order, enabled) VALUES (?, ?, ?, 1)`,
            [subId, brandId, i + 1]
          );
          report.subcategoryBrandsInserted++;
        }
      }
    }

    // 5. Seed Products, Product Images & Inventory (with backfill for existing products)
    const productMetaBySeedId = new Map<
      string,
      {
        resolvedId: string;
        name: string;
        name_bn: string | null;
        sku: string;
        category: string;
        image: string;
        unitPrice: number;
      }
    >();

    for (const prod of SEED_PRODUCTS) {
      const catId = categoryIdByName.get(prod.category.toLowerCase());
      if (!catId) {
        throw new Error(`Missing category "${prod.category}" for product "${prod.id}"`);
      }
      const subId = prod.subcategory
        ? subcategoryIdByKey.get(`${prod.category.toLowerCase()}::${prod.subcategory.toLowerCase()}`) || null
        : null;
      const brandId = prod.brand ? brandIdByName.get(prod.brand.toLowerCase()) || null : null;

      const productSlug = prod.slug.slice(0, 191);
      const originalPrice = prod.originalPrice ?? null;
      const promoDiscountPrice =
        typeof prod.discount_price === 'number' &&
        prod.discount_price > 0 &&
        prod.discount_price < prod.price
          ? prod.discount_price
          : null;
      const effectiveSellingPrice = promoDiscountPrice ?? prod.price;
      const discountPercent =
        originalPrice && originalPrice > effectiveSellingPrice
          ? Number((((originalPrice - effectiveSellingPrice) / originalPrice) * 100).toFixed(2))
          : null;

      const [existingProd] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM products WHERE id = ? OR sku = ? OR slug = ? LIMIT 1`,
        [prod.id, prod.sku, productSlug]
      );

      let resolvedProductId = prod.id;
      if (existingProd.length === 0) {
        await conn.execute(
          `INSERT INTO products
           (id, sku, barcode, slug, name, name_bn, category_id, subcategory_id, brand_id,
            short_description, description, warranty, warranty_bn, specs_json, tags_json,
            price, discount_price, original_price, discount_percent, unit, unit_bn,
            delivery_weight, primary_image_url, rating, reviews_count, badge,
            featured, best_seller, flash_sale, trending, is_new, claimed_percent, status, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            prod.id,
            prod.sku,
            prod.barcode || null,
            productSlug,
            prod.name,
            prod.name_bn,
            catId,
            subId,
            brandId,
            prod.short_description,
            prod.description,
            prod.warranty,
            prod.warranty_bn,
            prod.specs ? JSON.stringify(prod.specs) : null,
            JSON.stringify(prod.tags || []),
            prod.price,
            promoDiscountPrice,
            originalPrice,
            discountPercent,
            prod.unit,
            prod.unit_bn,
            prod.delivery_weight ?? null,
            prod.image,
            prod.rating,
            prod.reviewsCount,
            prod.badge || null,
            prod.featured ? 1 : 0,
            prod.best_seller ? 1 : 0,
            prod.flash_sale ? 1 : 0,
            prod.trending ? 1 : 0,
            prod.isNew ? 1 : 0,
            prod.claimedPercent ?? null,
            prod.status,
            prod.enabled ? 1 : 0,
          ]
        );
        report.productsInserted++;
      } else {
        resolvedProductId = String(existingProd[0].id);
      }

      // Backfill gallery images only when the product currently has none
      const [imgCountRows] = await conn.execute<RowDataPacket[]>(
        `SELECT COUNT(*) AS cnt FROM product_images WHERE product_id = ?`,
        [resolvedProductId]
      );
      if (Number(imgCountRows[0]?.cnt || 0) === 0) {
        const gallery = Array.from(new Set([prod.image, ...(prod.images || [])].filter(Boolean)));
        for (let idx = 0; idx < gallery.length; idx++) {
          const imgId = `pimg-${resolvedProductId}-${idx + 1}`.slice(0, 64);
          await conn.execute(
            `INSERT INTO product_images (id, product_id, image_url, is_primary, display_order)
             VALUES (?, ?, ?, ?, ?)`,
            [imgId, resolvedProductId, gallery[idx], idx === 0 ? 1 : 0, idx + 1]
          );
          report.productImagesInserted++;
        }
      }

      // Backfill inventory row only if missing for this product
      const [existingInv] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM inventory WHERE product_id = ? LIMIT 1`,
        [resolvedProductId]
      );
      if (existingInv.length === 0) {
        await conn.execute(
          `INSERT INTO inventory (id, product_id, stock_qty, reserved_qty, low_stock_threshold)
           VALUES (?, ?, ?, 0, 5)`,
          [`inv-${resolvedProductId}`.slice(0, 64), resolvedProductId, Math.max(0, prod.stock)]
        );
        report.inventoryInserted++;
      }

      productMetaBySeedId.set(prod.id, {
        resolvedId: resolvedProductId,
        name: prod.name,
        name_bn: prod.name_bn || null,
        sku: prod.sku,
        category: prod.category,
        image: prod.image,
        unitPrice: effectiveSellingPrice,
      });
    }

    // 6. Seed Testimonials
    for (const rev of SEED_TESTIMONIALS) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM testimonials WHERE id = ? LIMIT 1`,
        [rev.id]
      );
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO testimonials
           (id, name, location, role, avatar_url, rating, review_date, service, review_en, review_bn, display_order, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            rev.id,
            rev.name,
            rev.location,
            rev.role,
            rev.avatar,
            rev.rating,
            rev.date,
            rev.service,
            rev.reviewEn,
            rev.reviewBn,
            rev.order,
            rev.enabled ? 1 : 0,
          ]
        );
        report.testimonialsInserted++;
      }
    }

    // 7. Seed Hero Slide & Side Promotional Banners
    for (const slide of SEED_HERO_SLIDES) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM banners WHERE id = ? LIMIT 1`,
        [slide.id]
      );
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO banners
           (id, badge_text, badge_text_bn, title, title_bn, subtitle, subtitle_bn,
            discount_text, discount_text_bn, button_text, button_text_bn, image_url,
            position, category_id, destination_url, open_in_new_tab, display_order, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            slide.id,
            slide.badgeText,
            slide.badgeText_bn,
            slide.title,
            slide.title_bn,
            slide.subtitle,
            slide.subtitle_bn,
            slide.discountText,
            slide.discountText_bn,
            slide.buttonText,
            slide.buttonText_bn,
            slide.image_url || slide.image,
            slide.position || 'main_slider',
            slide.categoryId || null,
            slide.destination_url || null,
            slide.open_in_new_tab ? 1 : 0,
            slide.order,
            slide.enabled ? 1 : 0,
          ]
        );
        report.bannersInserted++;
      }
    }

    // 8. Seed Delivery Areas
    const areaIdBySeedId = new Map<string, string>();
    for (const area of SEED_DELIVERY_AREAS) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM delivery_areas WHERE id = ? OR name = ? LIMIT 1`,
        [area.id, area.name]
      );
      let resolvedAreaId = area.id;
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO delivery_areas
           (id, name, name_bn, shipping_charge, estimated_days, estimated_days_bn, active)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            area.id,
            area.name,
            area.name_bn,
            area.shippingCharge,
            area.estimatedDays,
            area.estimatedDays_bn,
            area.active ? 1 : 0,
          ]
        );
        report.deliveryAreasInserted++;
      } else {
        resolvedAreaId = String(existing[0].id);
      }
      areaIdBySeedId.set(area.id, resolvedAreaId);
    }

    // 9. Seed Measurement Units
    for (const unit of SEED_UNITS) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM measurement_units WHERE id = ? OR name = ? LIMIT 1`,
        [unit.id, unit.name]
      );
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO measurement_units (id, name, name_bn, display_order, enabled)
           VALUES (?, ?, ?, ?, ?)`,
          [unit.id, unit.name, unit.name_bn, unit.order, unit.enabled ? 1 : 0]
        );
        report.unitsInserted++;
      }
    }

    // 10. Seed Coupons
    const couponIdBySeedId = new Map<string, string>();
    for (const coupon of SEED_COUPONS) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM coupons WHERE id = ? OR code = ? LIMIT 1`,
        [coupon.id, coupon.code]
      );
      let resolvedCouponId = coupon.id;
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO coupons
           (id, code, description, discount_type, discount_value, min_order_amount, max_discount_amount, usage_limit, valid_from, valid_until, expires_at, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            coupon.id,
            coupon.code,
            coupon.description,
            coupon.discountType,
            coupon.discountValue,
            coupon.minAmount,
            coupon.maxDiscountAmount ?? null,
            coupon.usageLimit,
            coupon.validFrom ?? null,
            coupon.validUntil ?? coupon.expiry ?? null,
            coupon.expiry ?? coupon.validUntil ?? null,
            coupon.enabled ? 1 : 0,
          ]
        );
        report.couponsInserted++;
      } else {
        resolvedCouponId = String(existing[0].id);
      }
      couponIdBySeedId.set(coupon.id, resolvedCouponId);
    }

    // 11. Seed Site Settings (global, logo_settings, whatsapp_settings, repair_services)
    for (const [key, config] of Object.entries(SEED_SITE_SETTINGS)) {
      const [existing] = await conn.execute<RowDataPacket[]>(
        `SELECT setting_key FROM site_settings WHERE setting_key = ? LIMIT 1`,
        [key]
      );
      if (existing.length === 0) {
        await conn.execute(
          `INSERT INTO site_settings (setting_key, config_json) VALUES (?, ?)`,
          [key, JSON.stringify(config)]
        );
        report.siteSettingsInserted++;
      }
    }

    // 11b. Seed Payment Methods (COD, MANUAL_BANK, bKash, Nagad, SSLCommerz)
    for (const method of SEED_PAYMENT_METHODS) {
      const [existingMethod] = await conn.execute<RowDataPacket[]>(
        `SELECT code FROM payment_methods WHERE code = ? LIMIT 1`,
        [method.code]
      );
      if (existingMethod.length === 0) {
        await conn.execute(
          `INSERT INTO payment_methods
           (code, name, name_bn, description, enabled, mode, instructions, account_details_json, display_order)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            method.code,
            method.name,
            method.name_bn,
            method.description,
            method.enabled ? 1 : 0,
            method.mode,
            method.instructions,
            JSON.stringify(method.accountDetails),
            method.displayOrder,
          ]
        );
        report.paymentMethodsInserted++;
      }
    }

    // 12-16. Demo Data Guard (skip in production unless SEED_DEMO_DATA=true)
    const shouldSeedDemoData =
      process.env.NODE_ENV !== 'production' ||
      Boolean(env.SEED_DEMO_DATA) ||
      process.env.SEED_DEMO_DATA === 'true' ||
      process.env.SEED_DEMO_DATA === '1';

    if (shouldSeedDemoData) {
      // 12. Seed Sample Customer Accounts & customer role links
      const customerIdBySeedId = new Map<string, string>();
      for (const cust of SEED_DEMO_CUSTOMERS) {
        const normalizedEmail = cust.email.toLowerCase();
        const [existingCust] = await conn.execute<RowDataPacket[]>(
          `SELECT id FROM users WHERE id = ? OR email = ? OR phone = ? LIMIT 1`,
          [cust.id, normalizedEmail, cust.phone]
        );

      let resolvedCustId = cust.id;
      if (existingCust.length === 0) {
        const passwordHash = await bcrypt.hash(cust.password, 12);
        await conn.execute(
          `INSERT INTO users
           (id, name, email, phone, password_hash, provider, status, email_verified)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cust.id,
            cust.name,
            normalizedEmail,
            cust.phone,
            passwordHash,
            cust.provider,
            cust.status,
            cust.emailVerified ? 1 : 0,
          ]
        );
        report.customersInserted++;
      } else {
        resolvedCustId = String(existingCust[0].id);
      }

      const [existingRoleLink] = await conn.execute<RowDataPacket[]>(
        `SELECT user_id FROM user_roles WHERE user_id = ? AND role_id = 'role-customer' LIMIT 1`,
        [resolvedCustId]
      );
      if (existingRoleLink.length === 0) {
        await conn.execute(
          `INSERT INTO user_roles (user_id, role_id) VALUES (?, 'role-customer')`,
          [resolvedCustId]
        );
      }

      customerIdBySeedId.set(cust.id, resolvedCustId);
    }

    // 13. Seed Sample Customer Addresses
    const addressIdBySeedId = new Map<string, string>();
    for (const addr of SEED_DEMO_ADDRESSES) {
      const resolvedUserId = customerIdBySeedId.get(addr.userId) || addr.userId;
      const resolvedAreaId = areaIdBySeedId.get(addr.deliveryAreaId) || null;
      const [existingAddr] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM addresses WHERE id = ? LIMIT 1`,
        [addr.id]
      );

      let resolvedAddrId = addr.id;
      if (existingAddr.length === 0) {
        await conn.execute(
          `INSERT INTO addresses
           (id, user_id, label, recipient_name, phone, street_address, city, postal_code, delivery_area_id, is_default)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            addr.id,
            resolvedUserId,
            addr.label,
            addr.recipientName,
            addr.phone,
            addr.streetAddress,
            addr.city,
            addr.postalCode,
            resolvedAreaId,
            addr.isDefault ? 1 : 0,
          ]
        );
        report.addressesInserted++;
      } else {
        resolvedAddrId = String(existingAddr[0].id);
      }

      addressIdBySeedId.set(addr.id, resolvedAddrId);
    }

    // 14. Seed Sample Orders, Order Items & Payments
    for (const ord of SEED_DEMO_ORDERS) {
      const [existingOrder] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM orders WHERE id = ? OR order_number = ? LIMIT 1`,
        [ord.id, ord.orderNumber]
      );
      if (existingOrder.length > 0) {
        continue;
      }

      const resolvedUserId = customerIdBySeedId.get(ord.userId) || ord.userId;
      const resolvedAddrId = addressIdBySeedId.get(ord.addressId) || null;
      const resolvedAreaId = areaIdBySeedId.get(ord.deliveryAreaId) || null;
      const resolvedCouponId = ord.couponId ? couponIdBySeedId.get(ord.couponId) || null : null;

      let subtotal = 0;
      const resolvedItems: {
        id: string;
        productId: string;
        name: string;
        name_bn: string | null;
        sku: string;
        category: string;
        image: string;
        unitPrice: number;
        quantity: number;
        lineTotal: number;
      }[] = [];

      for (const item of ord.items) {
        const meta = productMetaBySeedId.get(item.productId);
        if (!meta) {
          throw new Error(`Missing product "${item.productId}" for sample order "${ord.id}"`);
        }
        const lineTotal = Number((meta.unitPrice * item.quantity).toFixed(2));
        subtotal += lineTotal;
        resolvedItems.push({
          id: item.id,
          productId: meta.resolvedId,
          name: meta.name,
          name_bn: meta.name_bn,
          sku: meta.sku,
          category: meta.category,
          image: meta.image,
          unitPrice: meta.unitPrice,
          quantity: item.quantity,
          lineTotal,
        });
      }

      const total = Math.max(0, Number((subtotal - ord.discountAmount + ord.deliveryFee).toFixed(2)));

      await conn.execute(
        `INSERT INTO orders
         (id, order_number, user_id, address_id, shipping_name, shipping_email, shipping_phone,
          shipping_address, shipping_city, shipping_postal_code, shipping_area, delivery_area_id,
          coupon_id, coupon_code, subtotal, discount_amount, delivery_fee, total,
          status, delivery_status, payment_method, payment_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ord.id,
          ord.orderNumber,
          resolvedUserId,
          resolvedAddrId,
          ord.shippingName,
          ord.shippingEmail,
          ord.shippingPhone,
          ord.shippingAddress,
          ord.shippingCity,
          ord.shippingPostalCode,
          ord.shippingArea,
          resolvedAreaId,
          resolvedCouponId,
          ord.couponCode,
          subtotal,
          ord.discountAmount,
          ord.deliveryFee,
          total,
          ord.status,
          ord.deliveryStatus,
          ord.paymentMethod,
          ord.paymentStatus,
        ]
      );
      report.ordersInserted++;

      for (const item of resolvedItems) {
        await conn.execute(
          `INSERT INTO order_items
           (id, order_id, product_id, product_name, product_name_bn, product_sku, product_category, product_image, unit_price, quantity, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            item.id,
            ord.id,
            item.productId,
            item.name,
            item.name_bn,
            item.sku,
            item.category,
            item.image,
            item.unitPrice,
            item.quantity,
            item.lineTotal,
          ]
        );
        report.orderItemsInserted++;
      }

      await conn.execute(
        `INSERT INTO payments
         (id, order_id, method, status, amount, provider, gateway_connected, sender_number, trx_id, transaction_id, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          ord.paymentId,
          ord.id,
          ord.paymentMethod,
          ord.paymentStatus,
          total,
          ord.paymentMethod,
          0,
          ord.senderNumber,
          ord.transactionId,
          ord.transactionId,
          ord.paymentNotes,
        ]
      );
      report.paymentsInserted++;

      await conn.execute(
        `UPDATE users
         SET total_orders = total_orders + 1,
             total_spent = total_spent + ?
         WHERE id = ?`,
        [ord.status === 'Cancelled' ? 0 : total, resolvedUserId]
      );

      if (resolvedCouponId) {
        await conn.execute(
          `UPDATE coupons SET used_count = used_count + 1 WHERE id = ?`,
          [resolvedCouponId]
        );
      }
    }

    // 15. Seed Sample Product Reviews (recalculate rating/count only for newly reviewed products)
    const touchedReviewProductIds = new Set<string>();
    for (const rev of SEED_DEMO_REVIEWS) {
      const [existingRev] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM reviews WHERE id = ? LIMIT 1`,
        [rev.id]
      );
      if (existingRev.length > 0) {
        continue;
      }

      const meta = productMetaBySeedId.get(rev.productId);
      if (!meta) {
        throw new Error(`Missing product "${rev.productId}" for sample review "${rev.id}"`);
      }
      const resolvedUserId = rev.userId ? customerIdBySeedId.get(rev.userId) || rev.userId : null;

      await conn.execute(
        `INSERT INTO reviews
         (id, product_id, user_id, author_name, rating, title, comment, verified_purchase, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rev.id,
          meta.resolvedId,
          resolvedUserId,
          rev.authorName,
          rev.rating,
          rev.title,
          rev.comment,
          rev.verifiedPurchase ? 1 : 0,
          rev.status,
        ]
      );
      report.reviewsInserted++;
      touchedReviewProductIds.add(meta.resolvedId);
    }

    for (const productId of touchedReviewProductIds) {
      const [aggRows] = await conn.execute<RowDataPacket[]>(
        `SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 5) AS avg_rating
         FROM reviews WHERE product_id = ? AND status = 'published'`,
        [productId]
      );
      const cnt = Number(aggRows[0]?.cnt || 0);
      if (cnt > 0) {
        const avgRating = Number(Number(aggRows[0]?.avg_rating || 5).toFixed(2));
        await conn.execute(
          `UPDATE products SET reviews_count = ?, rating = ? WHERE id = ?`,
          [cnt, avgRating, productId]
        );
      }
    }

    // 16. Seed Sample Carts & Wishlists (only populate items when the container row is newly created)
    for (const cartFixture of SEED_DEMO_CART_ITEMS) {
      const resolvedUserId = customerIdBySeedId.get(cartFixture.userId) || cartFixture.userId;
      const [existingCart] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM carts WHERE user_id = ? LIMIT 1`,
        [resolvedUserId]
      );
      if (existingCart.length > 0) {
        continue;
      }

      const cartId = `cart-demo-${resolvedUserId}`.slice(0, 64);
      await conn.execute(
        `INSERT INTO carts (id, user_id) VALUES (?, ?)`,
        [cartId, resolvedUserId]
      );
      report.cartsInserted++;

      for (const item of cartFixture.items) {
        const meta = productMetaBySeedId.get(item.productId);
        if (!meta) continue;
        await conn.execute(
          `INSERT INTO cart_items (id, cart_id, product_id, quantity) VALUES (?, ?, ?, ?)`,
          [item.id, cartId, meta.resolvedId, item.quantity]
        );
        report.cartItemsInserted++;
      }
    }

    for (const wishFixture of SEED_DEMO_WISHLIST_ITEMS) {
      const resolvedUserId = customerIdBySeedId.get(wishFixture.userId) || wishFixture.userId;
      const [existingWishlist] = await conn.execute<RowDataPacket[]>(
        `SELECT id FROM wishlists WHERE user_id = ? LIMIT 1`,
        [resolvedUserId]
      );
      if (existingWishlist.length > 0) {
        continue;
      }

      const wishlistId = `wish-demo-${resolvedUserId}`.slice(0, 64);
      await conn.execute(
        `INSERT INTO wishlists (id, user_id) VALUES (?, ?)`,
        [wishlistId, resolvedUserId]
      );
      report.wishlistsInserted++;

      for (const item of wishFixture.items) {
        const meta = productMetaBySeedId.get(item.productId);
        if (!meta) continue;
        await conn.execute(
          `INSERT INTO wishlist_items (id, wishlist_id, product_id) VALUES (?, ?, ?)`,
          [item.id, wishlistId, meta.resolvedId]
        );
        report.wishlistItemsInserted++;
      }
    }
  }

    return report;
  });
}

// Allow standalone CLI execution: `npx tsx database/seed.ts`
const invokedScript = process.argv[1] || '';
if (invokedScript.endsWith('database/seed.ts') || invokedScript.endsWith('database\\seed.ts')) {
  runMysqlSeed()
    .then(async (report) => {
      console.log('Alpha Tech MySQL seed completed:', JSON.stringify(report, null, 2));
      await closeDbPool();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Alpha Tech MySQL seed failed:', err instanceof Error ? err.message : err);
      await closeDbPool();
      process.exit(1);
    });
}
