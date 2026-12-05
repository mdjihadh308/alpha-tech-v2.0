import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { dbQuery, dbExecute, withTransaction } from '../config/db.ts';
import {
  createProductSchema,
  updateProductSchema,
  createCategorySchema,
  updateCategorySchema,
  createSubcategorySchema,
  updateSubcategorySchema,
  putSubcategoryBrandsSchema,
  createBrandSchema,
  updateBrandSchema,
  createUnitSchema,
  updateUnitSchema,
  updateInventorySchema,
} from '../validators/domainValidators.ts';
import { isMockDataEnabled } from '../config/env.ts';
import { mockRepo } from '../services/mockRepository.ts';
import { reconcilePublicIdMetadata } from '../services/storageService.ts';
import {
  ImageCandidateInput,
  deleteImagesIfUnreferenced,
  diffRemovedAssets,
  resolveCandidateAssets,
  withInProcessImageLocks,
  withLockedImageMutation,
} from '../services/imageLifecycleService.ts';
import { isDbLive, sendDbUnavailable, handleControllerError } from '../utils/controllerError.ts';
import { serializeProductForCaller } from '../utils/productSerializer.ts';

function slugifyText(input: string, fallbackPrefix = 'item'): string {
  const s = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || `${fallbackPrefix}-${crypto.randomUUID().slice(0, 6)}`;
}

function slugifyCategory(input: string): string {
  return slugifyText(input, 'cat');
}

function isAdminIncludeDisabled(req: Request): boolean {
  const wantsAll = req.query.includeDisabled === '1' || req.query.includeDisabled === 'true';
  const isStaff = Boolean(req.user?.roles?.some((r) => r === 'manager' || r === 'admin' || r === 'super_admin'));
  return wantsAll && isStaff;
}

// =============================================================
// PRODUCTS CONTROLLER
// =============================================================

function parseOptionalBoolFlag(val: unknown): boolean | null {
  if (val === '1' || val === 'true') return true;
  if (val === '0' || val === 'false') return false;
  return null;
}

const PRODUCT_SUMMARY_COLUMNS = `
  p.id, p.sku, p.barcode, p.slug, p.name, p.name_bn, p.category_id, p.subcategory_id, p.brand_id,
  p.short_description, p.short_description_bn, p.warranty, p.warranty_bn, p.tags_json,
  p.price, p.discount_price, p.original_price, p.discount_percent,
  p.unit, p.unit_bn, p.unit_value, p.delivery_weight,
  p.primary_image_url, p.primary_cloudinary_id, p.rating, p.reviews_count,
  p.badge, p.featured, p.best_seller, p.flash_sale, p.trending, p.is_new,
  p.claimed_percent, p.status, p.enabled, p.created_at, p.updated_at
`.trim();

export async function getProducts(req: Request, res: Response) {
  try {
    const {
      category,
      subcategory,
      brand,
      search,
      page = '1',
      limit = '20',
      status,
      summary,
      featured,
      flash_sale,
      is_new,
      best_seller,
    } = req.query;
    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(String(limit), 10) || 20));
    const offset = (pageNum - 1) * limitNum;
    const isSummary = summary === '1' || summary === 'true';

    const featuredFilter = parseOptionalBoolFlag(featured);
    const flashSaleFilter = parseOptionalBoolFlag(flash_sale);
    const isNewFilter = parseOptionalBoolFlag(is_new);
    const bestSellerFilter = parseOptionalBoolFlag(best_seller);

    if (await isDbLive()) {
      const conditions: string[] = [];
      if (!isAdminIncludeDisabled(req)) {
        conditions.push('p.enabled = 1');
      }
      const params: any[] = [];

      if (category) {
        conditions.push('(p.category_id = ? OR c.slug = ? OR c.name = ?)');
        params.push(category, category, category);
      }
      if (subcategory) {
        conditions.push('(p.subcategory_id = ? OR sc.slug = ? OR sc.name = ?)');
        params.push(subcategory, subcategory, subcategory);
      }
      if (brand) {
        conditions.push('(p.brand_id = ? OR b.slug = ? OR b.name = ?)');
        params.push(brand, brand, brand);
      }
      if (status) {
        conditions.push('p.status = ?');
        params.push(status);
      }
      if (featuredFilter !== null) {
        conditions.push('p.featured = ?');
        params.push(featuredFilter ? 1 : 0);
      }
      if (flashSaleFilter !== null) {
        conditions.push('p.flash_sale = ?');
        params.push(flashSaleFilter ? 1 : 0);
      }
      if (isNewFilter !== null) {
        conditions.push('p.is_new = ?');
        params.push(isNewFilter ? 1 : 0);
      }
      if (bestSellerFilter !== null) {
        conditions.push('p.best_seller = ?');
        params.push(bestSellerFilter ? 1 : 0);
      }
      if (search) {
        conditions.push('(p.name LIKE ? OR p.name_bn LIKE ? OR p.sku LIKE ?)');
        const searchPattern = `%${search}%`;
        params.push(searchPattern, searchPattern, searchPattern);
      }

      const selectCols = isSummary ? PRODUCT_SUMMARY_COLUMNS : 'p.*';
      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const sql = `
        SELECT ${selectCols}, c.name AS category_name, sc.name AS subcategory_name, b.name AS brand_name,
               COALESCE(i.stock_qty, 0) AS stock_qty,
               COALESCE(i.reserved_qty, 0) AS reserved_qty,
               COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold
        FROM products p
        LEFT JOIN categories c ON p.category_id = c.id
        LEFT JOIN subcategories sc ON p.subcategory_id = sc.id
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN inventory i ON p.id = i.product_id
        ${whereClause}
        ORDER BY p.created_at DESC
        LIMIT ? OFFSET ?
      `;
      params.push(limitNum, offset);

      const rows = await dbQuery<RowDataPacket[]>(sql, params);
      if (rows.length > 0) {
        if (isSummary) {
          for (const row of rows) {
            if (row.primary_image_url) {
              row.images = [row.primary_image_url];
            }
          }
        } else {
          const prodIds = rows.map((r) => String(r.id));
          const placeholders = prodIds.map(() => '?').join(',');
          const imgRows = await dbQuery<RowDataPacket[]>(
            `SELECT product_id, image_url FROM product_images WHERE product_id IN (${placeholders}) ORDER BY is_primary DESC, display_order ASC`,
            prodIds
          );
          const imgsByProd = new Map<string, string[]>();
          for (const ir of imgRows) {
            const pid = String(ir.product_id);
            const list = imgsByProd.get(pid) || [];
            list.push(String(ir.image_url));
            imgsByProd.set(pid, list);
          }
          for (const row of rows) {
            const gallery = imgsByProd.get(String(row.id));
            if (gallery && gallery.length > 0) {
              row.images = gallery;
            } else if (row.primary_image_url) {
              row.images = [row.primary_image_url];
            }
          }
        }
      }

      const countRows = await dbQuery<RowDataPacket[]>(
        `SELECT COUNT(*) AS total
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         LEFT JOIN subcategories sc ON p.subcategory_id = sc.id
         LEFT JOIN brands b ON p.brand_id = b.id
         ${whereClause}`,
        params.slice(0, -2)
      );
      const total = Number(countRows[0]?.total || 0);

      return res.json({
        success: true,
        data: rows.map((row) => serializeProductForCaller(req, row)),
        meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    // Local Mock / Offline fallback
    let list = [...mockRepo.products];
    if (!isAdminIncludeDisabled(req)) {
      list = list.filter((p) => p.enabled !== false && p.enabled !== 0);
    }
    if (category) {
      const catLower = String(category).toLowerCase();
      list = list.filter(
        (p) =>
          String(p.category_id || '').toLowerCase() === catLower ||
          String(p.category || '').toLowerCase() === catLower
      );
    }
    if (subcategory) {
      const subLower = String(subcategory).toLowerCase();
      list = list.filter(
        (p) =>
          String(p.subcategory_id || '').toLowerCase() === subLower ||
          String(p.subcategory || '').toLowerCase() === subLower
      );
    }
    if (brand) {
      const brandLower = String(brand).toLowerCase();
      list = list.filter(
        (p) =>
          String(p.brand_id || '').toLowerCase() === brandLower ||
          String(p.brand || '').toLowerCase() === brandLower
      );
    }
    if (status) {
      list = list.filter((p) => p.status === status);
    }
    if (featuredFilter !== null) {
      list = list.filter((p) => Boolean(p.featured) === featuredFilter);
    }
    if (flashSaleFilter !== null) {
      list = list.filter((p) => Boolean(p.flash_sale) === flashSaleFilter);
    }
    if (isNewFilter !== null) {
      list = list.filter((p) => Boolean(p.is_new ?? p.isNew) === isNewFilter);
    }
    if (bestSellerFilter !== null) {
      list = list.filter((p) => Boolean(p.best_seller) === bestSellerFilter);
    }
    if (search) {
      const q = String(search).toLowerCase();
      list = list.filter(
        (p) =>
          (p.name && p.name.toLowerCase().includes(q)) ||
          (p.name_bn && p.name_bn.includes(q)) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      );
    }

    const total = list.length;
    const paginated = list.slice(offset, offset + limitNum).map((p) => {
      const inv = mockRepo.inventory[p.id];
      return serializeProductForCaller(req, {
        ...p,
        stock_qty: inv ? inv.stock_qty : p.stock,
        reserved_qty: inv ? Number((inv as any).reserved_qty || 0) : 0,
        low_stock_threshold: inv ? inv.low_stock_threshold : 5,
      });
    });

    return res.json({
      success: true,
      data: paginated,
      meta: { page: pageNum, limit: limitNum, total, totalPages: Math.ceil(total / limitNum) },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'PRODUCTS_FETCH_ERROR', 'Catalog:getProducts');
  }
}

export async function getProductById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT p.*, c.name AS category_name, sc.name AS subcategory_name, b.name AS brand_name,
                COALESCE(i.stock_qty, 0) AS stock_qty,
                COALESCE(i.reserved_qty, 0) AS reserved_qty,
                COALESCE(i.low_stock_threshold, 5) AS low_stock_threshold
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         LEFT JOIN subcategories sc ON p.subcategory_id = sc.id
         LEFT JOIN brands b ON p.brand_id = b.id
         LEFT JOIN inventory i ON p.id = i.product_id
         WHERE p.id = ? OR p.slug = ? LIMIT 1`,
        [id, id]
      );
      if (rows.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      }
      const productRow = rows[0];
      const imgRows = await dbQuery<RowDataPacket[]>(
        `SELECT image_url FROM product_images WHERE product_id = ? ORDER BY is_primary DESC, display_order ASC`,
        [productRow.id]
      );
      if (imgRows.length > 0) {
        productRow.images = imgRows.map((r) => String(r.image_url));
      } else if (productRow.primary_image_url) {
        productRow.images = [productRow.primary_image_url];
      }
      return res.json({ success: true, data: serializeProductForCaller(req, productRow) });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const found = mockRepo.products.find((p) => String(p.id) === String(id) || p.slug === id);
    if (!found) {
      return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
    }
    const inv = mockRepo.inventory[found.id];
    return res.json({
      success: true,
      data: serializeProductForCaller(req, {
        ...found,
        stock_qty: inv ? inv.stock_qty : found.stock,
        reserved_qty: inv ? Number((inv as any).reserved_qty || 0) : 0,
        low_stock_threshold: inv ? inv.low_stock_threshold : 5,
      }),
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'PRODUCT_FETCH_ERROR', 'Catalog:getProductById');
  }
}

export async function createProduct(req: Request, res: Response) {
  try {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ') },
      });
    }

    const data = parsed.data;
    const id = `prod-${crypto.randomUUID().slice(0, 12)}`;
    const primaryCloudinaryId = reconcilePublicIdMetadata({
      nextUrl: data.primary_image_url,
      incomingPublicId: data.primary_cloudinary_id,
    });

    if (await isDbLive()) {
      const gallery = Array.from(
        new Set([data.primary_image_url, ...(Array.isArray(data.images) ? data.images : [])].filter(Boolean))
      );

      await withLockedImageMutation(
        [{ url: data.primary_image_url, publicId: primaryCloudinaryId }, ...gallery],
        async (conn) => {
          await conn.execute(
            `INSERT INTO products (
              id, sku, barcode, slug, name, name_bn, category_id, subcategory_id, brand_id,
              short_description, short_description_bn, description, description_bn, warranty, warranty_bn,
              specs_json, tags_json, price, discount_price, original_price, unit, unit_bn,
              primary_image_url, primary_cloudinary_id, status, enabled, featured, flash_sale, trending, is_new, badge
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              data.sku,
              data.barcode || null,
              data.slug,
              data.name,
              data.name_bn || null,
              data.category_id,
              data.subcategory_id || null,
              data.brand_id || null,
              data.short_description || null,
              data.short_description_bn || null,
              data.description,
              data.description_bn || null,
              data.warranty || null,
              data.warranty_bn || null,
              JSON.stringify(data.specs_json || []),
              JSON.stringify(data.tags_json || []),
              data.price,
              data.discount_price || null,
              data.original_price || null,
              data.unit,
              data.unit_bn || null,
              data.primary_image_url,
              primaryCloudinaryId,
              data.status,
              data.enabled ? 1 : 0,
              data.featured ? 1 : 0,
              data.flash_sale ? 1 : 0,
              data.trending ? 1 : 0,
              data.is_new ? 1 : 0,
              data.badge || null,
            ]
          );

          await conn.execute(
            `INSERT INTO inventory (id, product_id, stock_qty, low_stock_threshold) VALUES (?, ?, ?, ?)`,
            [`inv-${crypto.randomUUID().slice(0, 12)}`, id, data.stock, 5]
          );

          for (let i = 0; i < gallery.length; i++) {
            await conn.execute(
              `INSERT INTO product_images (id, product_id, image_url, cloudinary_public_id, is_primary, display_order)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                `img-${crypto.randomUUID().slice(0, 12)}`,
                id,
                gallery[i],
                i === 0 ? primaryCloudinaryId : null,
                i === 0 ? 1 : 0,
                i + 1,
              ]
            );
          }
        }
      );

      return res.status(201).json({
        success: true,
        data: { id, ...data, primary_cloudinary_id: primaryCloudinaryId, images: gallery },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const galleryMock = Array.from(
      new Set([data.primary_image_url, ...(Array.isArray(data.images) ? data.images : [])].filter(Boolean))
    );
    const incomingKeys = resolveCandidateAssets([
      { url: data.primary_image_url, publicId: primaryCloudinaryId },
      ...galleryMock,
    ]).map((a) => a.canonicalKey);

    const newProd = await withInProcessImageLocks(incomingKeys, async () => {
      const created = {
        id,
        ...data,
        primary_cloudinary_id: primaryCloudinaryId,
        stock_qty: data.stock,
        created_at: new Date().toISOString(),
      };
      mockRepo.products.unshift(created);
      mockRepo.inventory[id] = { stock_qty: data.stock, low_stock_threshold: 5 };
      return created;
    });

    return res.status(201).json({ success: true, data: newProd });
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, error: { code: 'PRODUCT_DUPLICATE', message: 'A product with this SKU or slug already exists.' } });
    }
    return handleControllerError(res, error, 'PRODUCT_CREATE_ERROR', 'Catalog:createProduct');
  }
}

export async function updateProduct(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ') },
      });
    }

    const data = parsed.data;

    if (await isDbLive()) {
      const incomingCandidates: ImageCandidateInput[] = [
        { url: data.primary_image_url, publicId: data.primary_cloudinary_id },
        ...(Array.isArray(data.images) ? data.images : []),
      ];

      const txResult = await withLockedImageMutation(incomingCandidates, async (conn) => {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, price, discount_price, primary_image_url, primary_cloudinary_id FROM products WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (existingRows.length === 0) {
          return { found: false as const, removedAssets: [], reconciledPrimaryPublicId: undefined as string | null | undefined };
        }

        const existing = existingRows[0];
        const effectivePrice = data.price !== undefined ? data.price : Number(existing.price);
        const effectiveDiscount =
          data.discount_price !== undefined
            ? data.discount_price
            : existing.discount_price !== null
              ? Number(existing.discount_price)
              : null;

        if (effectiveDiscount !== null && effectiveDiscount > 0 && effectiveDiscount >= effectivePrice) {
          throw Object.assign(new Error('Discount price must be strictly less than regular price'), {
            status: 400,
            code: 'VALIDATION_ERROR',
          });
        }

        const [oldImgRows] = await conn.execute<RowDataPacket[]>(
          `SELECT image_url, cloudinary_public_id FROM product_images WHERE product_id = ?`,
          [id]
        );

        const effectiveData: Record<string, any> = { ...data };
        let reconciledPrimaryPublicId: string | null | undefined = undefined;
        if (data.primary_image_url !== undefined || data.primary_cloudinary_id !== undefined) {
          reconciledPrimaryPublicId = reconcilePublicIdMetadata({
            nextUrl: data.primary_image_url,
            incomingPublicId: data.primary_cloudinary_id,
            existingUrl: existing.primary_image_url,
            existingPublicId: existing.primary_cloudinary_id,
          });
          effectiveData.primary_cloudinary_id = reconciledPrimaryPublicId;
        }

        const updates: string[] = [];
        const params: any[] = [];

        Object.entries(effectiveData).forEach(([key, value]) => {
          if (value !== undefined && key !== 'stock' && key !== 'images') {
            updates.push(`${key} = ?`);
            if (typeof value === 'boolean') {
              params.push(value ? 1 : 0);
            } else if (typeof value === 'object' && value !== null) {
              params.push(JSON.stringify(value));
            } else {
              params.push(value);
            }
          }
        });

        if (updates.length > 0) {
          params.push(id);
          await conn.execute(`UPDATE products SET ${updates.join(', ')} WHERE id = ?`, params);
        }

        if (data.stock !== undefined) {
          await conn.execute(
            `INSERT INTO inventory (id, product_id, stock_qty, low_stock_threshold)
             VALUES (?, ?, ?, 5)
             ON DUPLICATE KEY UPDATE stock_qty = VALUES(stock_qty)`,
            [`inv-${crypto.randomUUID().slice(0, 12)}`, id, data.stock]
          );
        }

        const previousCandidates: ImageCandidateInput[] = [
          { url: existing.primary_image_url, publicId: existing.primary_cloudinary_id },
          ...oldImgRows.map((r) => ({ url: r.image_url, publicId: r.cloudinary_public_id })),
        ];

        const nextPrimaryUrl =
          data.primary_image_url !== undefined ? data.primary_image_url : existing.primary_image_url;
        const nextPrimaryId =
          effectiveData.primary_cloudinary_id !== undefined
            ? effectiveData.primary_cloudinary_id
            : existing.primary_cloudinary_id;

        const keptCandidates: ImageCandidateInput[] = [
          { url: nextPrimaryUrl, publicId: nextPrimaryId },
        ];

        if (Array.isArray(data.images)) {
          const oldIdByUrl = new Map<string, string | null>();
          for (const oldRow of oldImgRows) {
            if (oldRow.image_url && oldRow.cloudinary_public_id) {
              oldIdByUrl.set(String(oldRow.image_url), String(oldRow.cloudinary_public_id));
            }
          }

          await conn.execute(`DELETE FROM product_images WHERE product_id = ?`, [id]);
          const gallery = Array.from(new Set(data.images.filter(Boolean)));
          for (let i = 0; i < gallery.length; i++) {
            const gUrl = gallery[i];
            const preservedGalleryId =
              gUrl === nextPrimaryUrl
                ? reconcilePublicIdMetadata({
                    nextUrl: gUrl,
                    incomingPublicId: nextPrimaryId ?? oldIdByUrl.get(gUrl) ?? null,
                  })
                : reconcilePublicIdMetadata({
                    nextUrl: gUrl,
                    incomingPublicId: oldIdByUrl.get(gUrl) ?? null,
                  });

            await conn.execute(
              `INSERT INTO product_images (id, product_id, image_url, cloudinary_public_id, is_primary, display_order)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [`img-${crypto.randomUUID().slice(0, 12)}`, id, gUrl, preservedGalleryId, i === 0 ? 1 : 0, i + 1]
            );
            keptCandidates.push({ url: gUrl, publicId: preservedGalleryId });
          }
        } else {
          for (const oldRow of oldImgRows) {
            keptCandidates.push({ url: oldRow.image_url, publicId: oldRow.cloudinary_public_id });
          }
        }

        const removedAssets = diffRemovedAssets(previousCandidates, keptCandidates);
        return { found: true as const, removedAssets, reconciledPrimaryPublicId };
      });

      if (!txResult.found) {
        return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      }

      if (txResult.removedAssets.length > 0) {
        await deleteImagesIfUnreferenced(txResult.removedAssets);
      }

      return res.json({
        success: true,
        data: {
          id,
          ...data,
          ...(txResult.reconciledPrimaryPublicId !== undefined
            ? { primary_cloudinary_id: txResult.reconciledPrimaryPublicId }
            : {}),
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const incomingKeys = resolveCandidateAssets([
      { url: data.primary_image_url, publicId: data.primary_cloudinary_id },
      ...(Array.isArray(data.images) ? data.images : []),
    ]).map((a) => a.canonicalKey);

    const mockResult = await withInProcessImageLocks(incomingKeys, async () => {
      const idx = mockRepo.products.findIndex((p) => String(p.id) === String(id));
      if (idx === -1) {
        return { found: false as const, errorMsg: null as string | null, nextProd: null as any, removedAssets: [] as any[] };
      }

      const existing = mockRepo.products[idx];
      const nextPrimaryCloudinaryId =
        data.primary_image_url !== undefined || data.primary_cloudinary_id !== undefined
          ? reconcilePublicIdMetadata({
              nextUrl: data.primary_image_url,
              incomingPublicId: data.primary_cloudinary_id,
              existingUrl: existing.primary_image_url ?? existing.image,
              existingPublicId: existing.primary_cloudinary_id,
            })
          : existing.primary_cloudinary_id ?? null;

      const nextProd = {
        ...existing,
        ...data,
        primary_cloudinary_id: nextPrimaryCloudinaryId,
      };
      if (nextProd.discount_price && nextProd.discount_price > 0 && nextProd.discount_price >= nextProd.price) {
        return {
          found: true as const,
          errorMsg: 'Discount price must be strictly less than regular price',
          nextProd: null,
          removedAssets: [],
        };
      }

      const prevCandidates: ImageCandidateInput[] = [
        { url: existing.primary_image_url ?? existing.image, publicId: existing.primary_cloudinary_id },
        ...(Array.isArray(existing.images) ? existing.images : []),
      ];
      const nextCandidates: ImageCandidateInput[] = [
        { url: nextProd.primary_image_url ?? nextProd.image, publicId: nextProd.primary_cloudinary_id },
        ...(Array.isArray(nextProd.images) ? nextProd.images : []),
      ];
      const removedAssets = diffRemovedAssets(prevCandidates, nextCandidates);

      mockRepo.products[idx] = nextProd;
      if (data.stock !== undefined) {
        mockRepo.inventory[id] = { stock_qty: data.stock, low_stock_threshold: 5 };
      }

      return { found: true as const, errorMsg: null, nextProd, removedAssets };
    });

    if (!mockResult.found) {
      return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
    }
    if (mockResult.errorMsg) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: mockResult.errorMsg },
      });
    }

    if (mockResult.removedAssets.length > 0) {
      await deleteImagesIfUnreferenced(mockResult.removedAssets, { dbMode: 'mock' });
    }

    return res.json({ success: true, data: mockResult.nextProd });
  } catch (error: any) {
    if (error?.status === 400 && error?.code === 'VALIDATION_ERROR') {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: error.message } });
    }
    return handleControllerError(res, error, 'PRODUCT_UPDATE_ERROR', 'Catalog:updateProduct');
  }
}

export async function deleteProduct(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const snapshot = await withTransaction(async (conn) => {
        const [prodRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, primary_image_url, primary_cloudinary_id FROM products WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (prodRows.length === 0) {
          return null;
        }
        const existingProd = prodRows[0];

        const [imgRows] = await conn.execute<RowDataPacket[]>(
          `SELECT image_url, cloudinary_public_id FROM product_images WHERE product_id = ?`,
          [id]
        );

        const [result] = await conn.execute<ResultSetHeader>(
          `DELETE FROM products WHERE id = ?`,
          [id]
        );
        if (result.affectedRows === 0) {
          return null;
        }

        const candidates: ImageCandidateInput[] = [
          { url: existingProd.primary_image_url, publicId: existingProd.primary_cloudinary_id },
          ...imgRows.map((ir) => ({ url: ir.image_url, publicId: ir.cloudinary_public_id })),
        ];
        return candidates;
      });

      if (!snapshot) {
        return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      }

      await deleteImagesIfUnreferenced(snapshot);
      return res.json({ success: true, data: { id, deleted: true } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const existing = mockRepo.products.find((p) => String(p.id) === String(id));
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
    }

    mockRepo.products = mockRepo.products.filter((p) => String(p.id) !== String(id));
    delete mockRepo.inventory[id];

    const candidates: ImageCandidateInput[] = [
      { url: existing.primary_image_url ?? existing.image, publicId: existing.primary_cloudinary_id },
      ...(Array.isArray(existing.images) ? existing.images : []),
    ];
    await deleteImagesIfUnreferenced(candidates, { dbMode: 'mock' });

    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'PRODUCT_DELETE_ERROR', 'Catalog:deleteProduct');
  }
}

// =============================================================
// CATEGORIES & SUBCATEGORIES CONTROLLER
// =============================================================

async function fetchBrandsBySubcategoryDb(includeDisabled: boolean): Promise<Map<string, any[]>> {
  const brandsBySub = new Map<string, any[]>();
  try {
    const subBrandRows = await dbQuery<RowDataPacket[]>(
      `SELECT sb.subcategory_id, sb.brand_id, sb.display_order AS link_order, sb.enabled AS link_enabled,
              b.slug, b.name, b.name_bn, b.logo_url, b.color, b.display_order AS brand_order, b.enabled AS brand_enabled
       FROM subcategory_brands sb
       JOIN brands b ON sb.brand_id = b.id
       ${includeDisabled ? '' : 'WHERE sb.enabled = 1 AND b.enabled = 1'}
       ORDER BY sb.display_order ASC, b.display_order ASC, b.name ASC`
    );
    for (const row of subBrandRows) {
      const subId = String(row.subcategory_id);
      const list = brandsBySub.get(subId) || [];
      list.push({
        id: String(row.brand_id),
        slug: row.slug,
        name: row.name,
        name_bn: row.name_bn || undefined,
        logo_url: row.logo_url || '',
        color: row.color || '#2563EB',
        display_order: Number(row.link_order ?? row.brand_order ?? 0),
        enabled: Boolean(row.link_enabled) && Boolean(row.brand_enabled),
        link_enabled: Boolean(row.link_enabled),
        brand_enabled: Boolean(row.brand_enabled),
      });
      brandsBySub.set(subId, list);
    }
  } catch (err: any) {
    if (err?.code !== 'ER_NO_SUCH_TABLE') throw err;
  }
  return brandsBySub;
}

function buildBrandsBySubcategoryMock(includeDisabled: boolean): Map<string, any[]> {
  const brandsBySub = new Map<string, any[]>();
  const brandById = new Map(mockRepo.brands.map((b) => [String(b.id), b]));
  const links = [...(mockRepo.subcategoryBrands || [])].sort(
    (a, b) => Number(a.display_order ?? 0) - Number(b.display_order ?? 0)
  );
  for (const link of links) {
    const br = brandById.get(String(link.brand_id));
    if (!br) continue;
    const linkEnabled = link.enabled !== false;
    const brandEnabled = br.enabled !== false && br.enabled !== 0;
    if (!includeDisabled && (!linkEnabled || !brandEnabled)) continue;
    const subId = String(link.subcategory_id);
    const list = brandsBySub.get(subId) || [];
    list.push({
      id: String(br.id),
      slug: br.slug,
      name: br.name,
      name_bn: br.name_bn || undefined,
      logo_url: br.logo_url || br.logo || '',
      color: br.color || '#2563EB',
      display_order: Number(link.display_order ?? br.display_order ?? br.order ?? 0),
      enabled: linkEnabled && brandEnabled,
      link_enabled: linkEnabled,
      brand_enabled: brandEnabled,
    });
    brandsBySub.set(subId, list);
  }
  for (const [subId, list] of brandsBySub.entries()) {
    list.sort(
      (a, b) =>
        Number(a.display_order ?? 0) - Number(b.display_order ?? 0) ||
        String(a.name || '').localeCompare(String(b.name || ''))
    );
    brandsBySub.set(subId, list);
  }
  return brandsBySub;
}

export async function getCategories(req: Request, res: Response) {
  try {
    const includeDisabled = isAdminIncludeDisabled(req);
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT c.*, COUNT(p.id) AS product_count
         FROM categories c
         LEFT JOIN products p ON c.id = p.category_id AND p.enabled = 1
         ${includeDisabled ? '' : 'WHERE c.enabled = 1'}
         GROUP BY c.id
         ORDER BY c.display_order ASC, c.name ASC`
      );
      const subRows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM subcategories ${includeDisabled ? '' : 'WHERE enabled = 1'} ORDER BY display_order ASC, name ASC`
      );
      const brandsBySub = await fetchBrandsBySubcategoryDb(includeDisabled);
      const subsByCat = new Map<string, any[]>();
      for (const sr of subRows) {
        const cid = String(sr.category_id);
        const subId = String(sr.id);
        const list = subsByCat.get(cid) || [];
        list.push({
          id: subId,
          category_id: cid,
          name: sr.name,
          name_bn: sr.name_bn || undefined,
          slug: sr.slug,
          display_order: Number(sr.display_order ?? 0),
          enabled: Boolean(sr.enabled),
          brands: brandsBySub.get(subId) || [],
        });
        subsByCat.set(cid, list);
      }
      for (const r of rows) {
        r.subcategories = subsByCat.get(String(r.id)) || [];
      }
      return res.json({ success: true, data: rows });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const brandsBySub = buildBrandsBySubcategoryMock(includeDisabled);
    const list = mockRepo.categories
      .filter((c) => includeDisabled || (c.enabled !== false && c.enabled !== 0))
      .sort(
        (a, b) =>
          Number(a.display_order ?? a.order ?? 0) - Number(b.display_order ?? b.order ?? 0) ||
          String(a.name || '').localeCompare(String(b.name || ''))
      )
      .map((c) => ({
        ...c,
        subcategories: (mockRepo.subcategories || [])
          .filter(
            (sc) =>
              String(sc.category_id) === String(c.id) &&
              (includeDisabled || (sc.enabled !== false && sc.enabled !== 0))
          )
          .sort(
            (a, b) =>
              Number(a.display_order ?? 0) - Number(b.display_order ?? 0) ||
              String(a.name || '').localeCompare(String(b.name || ''))
          )
          .map((sc) => ({
            ...sc,
            brands: brandsBySub.get(String(sc.id)) || [],
          })),
      }));
    return res.json({ success: true, data: list });
  } catch (error: any) {
    return handleControllerError(res, error, 'CATEGORIES_FETCH_ERROR', 'Catalog:getCategories');
  }
}

export async function createCategory(req: Request, res: Response) {
  try {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;
    const id = `cat-${crypto.randomUUID().slice(0, 8)}`;
    const slug = data.slug || slugifyCategory(data.name);
    const imageUrl = data.image_url ?? null;
    const cloudinaryPublicId = reconcilePublicIdMetadata({
      nextUrl: imageUrl,
      incomingPublicId: data.cloudinary_public_id,
    });

    if (await isDbLive()) {
      try {
        await withLockedImageMutation(
          [{ url: imageUrl, publicId: cloudinaryPublicId }],
          async (conn) => {
            await conn.execute(
              `INSERT INTO categories (id, slug, name, name_bn, image_url, cloudinary_public_id, bg_color, text_color, display_order, enabled)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                id,
                slug,
                data.name,
                data.name_bn || null,
                imageUrl,
                cloudinaryPublicId,
                data.bg_color,
                data.text_color,
                data.display_order,
                data.enabled ? 1 : 0,
              ]
            );
          }
        );
      } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({
            success: false,
            error: { code: 'CATEGORY_ALREADY_EXISTS', message: 'A category with this name or slug already exists.' },
          });
        }
        throw err;
      }

      return res.status(201).json({
        success: true,
        data: {
          id,
          ...data,
          slug,
          image_url: imageUrl,
          cloudinary_public_id: cloudinaryPublicId,
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const dup = mockRepo.categories.some(
      (c) =>
        String(c.name || '').toLowerCase() === data.name.toLowerCase() ||
        String(c.slug || '').toLowerCase() === slug.toLowerCase()
    );
    if (dup) {
      return res.status(409).json({
        success: false,
        error: { code: 'CATEGORY_ALREADY_EXISTS', message: 'A category with this name or slug already exists.' },
      });
    }
    const incomingKeys = resolveCandidateAssets([
      { url: imageUrl, publicId: cloudinaryPublicId },
    ]).map((a) => a.canonicalKey);
    const newCat = await withInProcessImageLocks(incomingKeys, async () => {
      const created = {
        id,
        ...data,
        slug,
        image_url: imageUrl,
        image: imageUrl || '',
        cloudinary_public_id: cloudinaryPublicId,
      };
      mockRepo.categories.push(created);
      return created;
    });
    return res.status(201).json({ success: true, data: newCat });
  } catch (error: any) {
    return handleControllerError(res, error, 'CATEGORY_CREATE_ERROR', 'Catalog:createCategory');
  }
}

export async function updateCategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }

    const data: Record<string, any> = { ...parsed.data };

    if (await isDbLive()) {
      const txResult = await withLockedImageMutation(
        [{ url: data.image_url, publicId: data.cloudinary_public_id }],
        async (conn) => {
          const [existingRows] = await conn.execute<RowDataPacket[]>(
            `SELECT id, image_url, cloudinary_public_id FROM categories WHERE id = ? LIMIT 1 FOR UPDATE`,
            [id]
          );
          if (existingRows.length === 0) {
            return { found: false as const, removedAssets: [] };
          }
          const existing = existingRows[0];

          const effectiveData: Record<string, any> = { ...data };
          if (data.image_url !== undefined || data.cloudinary_public_id !== undefined) {
            effectiveData.cloudinary_public_id = reconcilePublicIdMetadata({
              nextUrl: data.image_url,
              incomingPublicId: data.cloudinary_public_id,
              existingUrl: existing.image_url,
              existingPublicId: existing.cloudinary_public_id,
            });
          }

          const updates: string[] = [];
          const params: any[] = [];
          Object.entries(effectiveData).forEach(([key, val]) => {
            if (val !== undefined) {
              updates.push(`${key} = ?`);
              params.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
            }
          });

          if (updates.length > 0) {
            params.push(id);
            await conn.execute(`UPDATE categories SET ${updates.join(', ')} WHERE id = ?`, params);
          }

          const nextUrl = data.image_url !== undefined ? data.image_url : existing.image_url;
          const nextPublicId =
            effectiveData.cloudinary_public_id !== undefined
              ? effectiveData.cloudinary_public_id
              : existing.cloudinary_public_id;
          const removedAssets = diffRemovedAssets(
            [{ url: existing.image_url, publicId: existing.cloudinary_public_id }],
            [{ url: nextUrl, publicId: nextPublicId }]
          );
          return { found: true as const, removedAssets };
        }
      ).catch((err: any) => {
        if (err?.code === 'ER_DUP_ENTRY') {
          throw Object.assign(new Error('A category with this name or slug already exists.'), {
            status: 409,
            code: 'CATEGORY_ALREADY_EXISTS',
          });
        }
        throw err;
      });

      if (!txResult.found) {
        return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found' } });
      }

      if (txResult.removedAssets.length > 0) {
        await deleteImagesIfUnreferenced(txResult.removedAssets);
      }

      const updatedRows = await dbQuery<RowDataPacket[]>(`SELECT * FROM categories WHERE id = ? LIMIT 1`, [id]);
      return res.json({ success: true, data: updatedRows[0] || { id, ...data } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = resolveCandidateAssets([
      { url: data.image_url, publicId: data.cloudinary_public_id },
    ]).map((a) => a.canonicalKey);

    const mockResult = await withInProcessImageLocks(incomingKeys, async () => {
      const idx = mockRepo.categories.findIndex((c) => String(c.id) === String(id));
      if (idx === -1) {
        return { found: false as const, dup: false, nextCat: null as any, removedAssets: [] as any[] };
      }

      const existing = mockRepo.categories[idx];
      const dup = mockRepo.categories.some(
        (c, i) =>
          i !== idx &&
          ((data.name && String(c.name || '').toLowerCase() === String(data.name).toLowerCase()) ||
            (data.slug && String(c.slug || '').toLowerCase() === String(data.slug).toLowerCase()))
      );
      if (dup) {
        return { found: true as const, dup: true, nextCat: null as any, removedAssets: [] as any[] };
      }

      const prevUrl = existing.image_url ?? existing.image ?? null;
      const prevPublicId = existing.cloudinary_public_id ?? null;
      const effectiveCloudinaryId =
        data.image_url !== undefined || data.cloudinary_public_id !== undefined
          ? reconcilePublicIdMetadata({
              nextUrl: data.image_url,
              incomingPublicId: data.cloudinary_public_id,
              existingUrl: prevUrl,
              existingPublicId: prevPublicId,
            })
          : prevPublicId;

      const nextCat = {
        ...existing,
        ...data,
        cloudinary_public_id: effectiveCloudinaryId,
        ...(data.image_url !== undefined ? { image: data.image_url || '' } : {}),
      };
      mockRepo.categories[idx] = nextCat;

      const nextUrl = data.image_url !== undefined ? data.image_url : prevUrl;
      const removedAssets = diffRemovedAssets(
        [{ url: prevUrl, publicId: prevPublicId }],
        [{ url: nextUrl, publicId: effectiveCloudinaryId }]
      );
      return { found: true as const, dup: false, nextCat, removedAssets };
    });

    if (!mockResult.found) {
      return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found' } });
    }
    if (mockResult.dup) {
      return res.status(409).json({
        success: false,
        error: { code: 'CATEGORY_ALREADY_EXISTS', message: 'A category with this name or slug already exists.' },
      });
    }

    if (mockResult.removedAssets.length > 0) {
      await deleteImagesIfUnreferenced(mockResult.removedAssets, { dbMode: 'mock' });
    }

    return res.json({ success: true, data: mockResult.nextCat });
  } catch (error: any) {
    if (error?.status === 409 && error?.code === 'CATEGORY_ALREADY_EXISTS') {
      return res.status(409).json({ success: false, error: { code: error.code, message: error.message } });
    }
    return handleControllerError(res, error, 'CATEGORY_UPDATE_ERROR', 'Catalog:updateCategory');
  }
}

export async function deleteCategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const outcome = await withTransaction(async (conn) => {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, image_url, cloudinary_public_id FROM categories WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (existingRows.length === 0) {
          return { found: false as const, inUse: null as null | { productCount: number; subcategoryCount: number }, existing: null as any };
        }
        const existing = existingRows[0];

        const [prodCountRows] = await conn.execute<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM products WHERE category_id = ?`,
          [id]
        );
        const [subCountRows] = await conn.execute<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM subcategories WHERE category_id = ?`,
          [id]
        );
        const productCount = Number(prodCountRows[0]?.cnt || 0);
        const subcategoryCount = Number(subCountRows[0]?.cnt || 0);

        if (productCount > 0 || subcategoryCount > 0) {
          return { found: true as const, inUse: { productCount, subcategoryCount }, existing: null };
        }

        await conn.execute(`DELETE FROM categories WHERE id = ?`, [id]);
        return { found: true as const, inUse: null, existing };
      });

      if (!outcome.found) {
        return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found' } });
      }
      if (outcome.inUse) {
        return res.status(409).json({
          success: false,
          error: {
            code: 'CATEGORY_IN_USE',
            message: `Cannot delete category because ${outcome.inUse.productCount} product(s) and ${outcome.inUse.subcategoryCount} subcategory(ies) still reference it. Reassign or remove them first, or deactivate the category instead.`,
          },
        });
      }

      await deleteImagesIfUnreferenced([
        { url: outcome.existing.image_url, publicId: outcome.existing.cloudinary_public_id },
      ]);
      return res.json({ success: true, data: { id, deleted: true } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const existing = mockRepo.categories.find((c) => String(c.id) === String(id));
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Category not found' } });
    }

    const productCount = mockRepo.products.filter(
      (p) => String(p.category_id || p.categoryId) === String(id)
    ).length;
    const subcategoryCount = mockRepo.subcategories.filter(
      (s) => String(s.category_id) === String(id)
    ).length;

    if (productCount > 0 || subcategoryCount > 0) {
      return res.status(409).json({
        success: false,
        error: {
          code: 'CATEGORY_IN_USE',
          message: `Cannot delete category because ${productCount} product(s) and ${subcategoryCount} subcategory(ies) still reference it. Reassign or remove them first, or deactivate the category instead.`,
        },
      });
    }

    mockRepo.categories = mockRepo.categories.filter((c) => String(c.id) !== String(id));
    await deleteImagesIfUnreferenced(
      [{ url: existing.image_url ?? existing.image, publicId: existing.cloudinary_public_id }],
      { dbMode: 'mock' }
    );
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'CATEGORY_DELETE_ERROR', 'Catalog:deleteCategory');
  }
}

function normalizeBrandAssignments(
  brandAssignments?: Array<{ brand_id: string; display_order?: number; enabled?: boolean }>,
  brandIds?: string[]
): Array<{ brand_id: string; display_order: number; enabled: boolean }> | undefined {
  if (Array.isArray(brandAssignments)) {
    const seen = new Set<string>();
    const normalized: Array<{ brand_id: string; display_order: number; enabled: boolean }> = [];
    brandAssignments.forEach((item, idx) => {
      const bid = String(item.brand_id || '').trim();
      if (!bid || seen.has(bid)) return;
      seen.add(bid);
      normalized.push({
        brand_id: bid,
        display_order: Number.isFinite(item.display_order) ? Number(item.display_order) : idx + 1,
        enabled: item.enabled !== false,
      });
    });
    return normalized;
  }
  if (Array.isArray(brandIds)) {
    const seen = new Set<string>();
    const normalized: Array<{ brand_id: string; display_order: number; enabled: boolean }> = [];
    brandIds.forEach((id, idx) => {
      const bid = String(id || '').trim();
      if (!bid || seen.has(bid)) return;
      seen.add(bid);
      normalized.push({
        brand_id: bid,
        display_order: idx + 1,
        enabled: true,
      });
    });
    return normalized;
  }
  return undefined;
}

async function replaceSubcategoryBrandsDb(
  subcategoryId: string,
  assignments: Array<{ brand_id: string; display_order: number; enabled: boolean }>
) {
  if (assignments.length > 0) {
    const brandIds = assignments.map((a) => a.brand_id);
    const placeholders = brandIds.map(() => '?').join(',');
    const existingBrands = await dbQuery<RowDataPacket[]>(
      `SELECT id FROM brands WHERE id IN (${placeholders})`,
      brandIds
    );
    const validSet = new Set(existingBrands.map((b) => String(b.id)));
    const invalidId = brandIds.find((id) => !validSet.has(id));
    if (invalidId) {
      const err: any = new Error(`Brand "${invalidId}" does not exist.`);
      err.statusCode = 400;
      err.errorCode = 'INVALID_BRAND_ID';
      throw err;
    }
  }

  await withTransaction(async (conn) => {
    await conn.execute(`DELETE FROM subcategory_brands WHERE subcategory_id = ?`, [subcategoryId]);
    for (const item of assignments) {
      await conn.execute(
        `INSERT INTO subcategory_brands (subcategory_id, brand_id, display_order, enabled) VALUES (?, ?, ?, ?)`,
        [subcategoryId, item.brand_id, item.display_order, item.enabled ? 1 : 0]
      );
    }
  });
}

function replaceSubcategoryBrandsMock(
  subcategoryId: string,
  assignments: Array<{ brand_id: string; display_order: number; enabled: boolean }>
) {
  const validSet = new Set(mockRepo.brands.map((b) => String(b.id)));
  const invalidId = assignments.find((a) => !validSet.has(a.brand_id))?.brand_id;
  if (invalidId) {
    const err: any = new Error(`Brand "${invalidId}" does not exist.`);
    err.statusCode = 400;
    err.errorCode = 'INVALID_BRAND_ID';
    throw err;
  }
  mockRepo.subcategoryBrands = (mockRepo.subcategoryBrands || []).filter(
    (sb) => String(sb.subcategory_id) !== String(subcategoryId)
  );
  for (const item of assignments) {
    mockRepo.subcategoryBrands.push({
      subcategory_id: String(subcategoryId),
      brand_id: String(item.brand_id),
      display_order: item.display_order,
      enabled: item.enabled !== false,
    });
  }
}

// Subcategories
export async function getSubcategories(req: Request, res: Response) {
  try {
    const categoryId = typeof req.query.category_id === 'string' ? req.query.category_id.trim() : undefined;
    const includeDisabled = isAdminIncludeDisabled(req);
    if (await isDbLive()) {
      const conditions: string[] = [];
      const params: any[] = [];
      if (!includeDisabled) conditions.push('enabled = 1');
      if (categoryId) {
        conditions.push('category_id = ?');
        params.push(categoryId);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM subcategories ${where} ORDER BY display_order ASC, name ASC`,
        params
      );
      const brandsBySub = await fetchBrandsBySubcategoryDb(includeDisabled);
      for (const row of rows) {
        const assigned = brandsBySub.get(String(row.id)) || [];
        row.brands = assigned;
        row.brand_ids = assigned.map((b) => b.id);
      }
      return res.json({ success: true, data: rows });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const brandsBySub = buildBrandsBySubcategoryMock(includeDisabled);
    let subs = [...mockRepo.subcategories].filter(
      (s) => includeDisabled || (s.enabled !== false && s.enabled !== 0)
    );
    if (categoryId) {
      subs = subs.filter((s) => String(s.category_id) === String(categoryId));
    }
    subs.sort(
      (a, b) =>
        Number(a.display_order ?? 0) - Number(b.display_order ?? 0) ||
        String(a.name || '').localeCompare(String(b.name || ''))
    );
    const enriched = subs.map((s) => {
      const assigned = brandsBySub.get(String(s.id)) || [];
      return {
        ...s,
        brands: assigned,
        brand_ids: assigned.map((b) => b.id),
      };
    });
    return res.json({ success: true, data: enriched });
  } catch (error: any) {
    return handleControllerError(res, error, 'SUBCATEGORIES_FETCH_ERROR', 'Catalog:getSubcategories');
  }
}

export async function createSubcategory(req: Request, res: Response) {
  try {
    const parsed = createSubcategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const { brand_assignments, brand_ids, ...scalarData } = parsed.data;
    const assignments = normalizeBrandAssignments(brand_assignments, brand_ids);
    const id = `sub-${crypto.randomUUID().slice(0, 8)}`;
    const slug = (scalarData.slug || slugifyText(scalarData.name, 'sub')).slice(0, 127);

    if (await isDbLive()) {
      const catRows = await dbQuery<RowDataPacket[]>(`SELECT id FROM categories WHERE id = ? LIMIT 1`, [scalarData.category_id]);
      if (catRows.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Parent category not found' } });
      }
      if (assignments && assignments.length > 0) {
        const brandIds = assignments.map((a) => a.brand_id);
        const placeholders = brandIds.map(() => '?').join(',');
        const existingBrands = await dbQuery<RowDataPacket[]>(
          `SELECT id FROM brands WHERE id IN (${placeholders})`,
          brandIds
        );
        const validSet = new Set(existingBrands.map((b) => String(b.id)));
        const invalidId = brandIds.find((bid) => !validSet.has(bid));
        if (invalidId) {
          return res.status(400).json({
            success: false,
            error: { code: 'INVALID_BRAND_ID', message: `Brand "${invalidId}" does not exist.` },
          });
        }
      }
      try {
        await dbExecute(
          `INSERT INTO subcategories (id, category_id, slug, name, name_bn, display_order, enabled)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [id, scalarData.category_id, slug, scalarData.name, scalarData.name_bn || null, scalarData.display_order, scalarData.enabled ? 1 : 0]
        );
      } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({
            success: false,
            error: { code: 'SUBCATEGORY_ALREADY_EXISTS', message: 'A subcategory with this name or slug already exists in this category.' },
          });
        }
        throw err;
      }

      if (assignments !== undefined) {
        try {
          await replaceSubcategoryBrandsDb(id, assignments);
        } catch (err: any) {
          if (err?.statusCode) {
            return res.status(err.statusCode).json({ success: false, error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message } });
          }
          throw err;
        }
      }

      const brandsBySub = await fetchBrandsBySubcategoryDb(true);
      const brands = brandsBySub.get(id) || [];
      return res.status(201).json({
        success: true,
        data: { id, ...scalarData, slug, brands, brand_ids: brands.map((b) => b.id) },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const parentCat = mockRepo.categories.find((c) => String(c.id) === String(scalarData.category_id));
    if (!parentCat) {
      return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Parent category not found' } });
    }
    const dup = mockRepo.subcategories.some(
      (s) =>
        String(s.category_id) === String(scalarData.category_id) &&
        (String(s.name || '').toLowerCase() === scalarData.name.toLowerCase() ||
          String(s.slug || '').toLowerCase() === slug.toLowerCase())
    );
    if (dup) {
      return res.status(409).json({
        success: false,
        error: { code: 'SUBCATEGORY_ALREADY_EXISTS', message: 'A subcategory with this name or slug already exists in this category.' },
      });
    }
    const newSub = { id, ...scalarData, slug };
    mockRepo.subcategories.push(newSub);
    if (assignments !== undefined) {
      try {
        replaceSubcategoryBrandsMock(id, assignments);
      } catch (err: any) {
        mockRepo.subcategories = mockRepo.subcategories.filter((s) => s.id !== id);
        if (err?.statusCode) {
          return res.status(err.statusCode).json({ success: false, error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message } });
        }
        throw err;
      }
    }
    const brands = buildBrandsBySubcategoryMock(true).get(id) || [];
    return res.status(201).json({
      success: true,
      data: { ...newSub, brands, brand_ids: brands.map((b) => b.id) },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'SUBCATEGORY_CREATE_ERROR', 'Catalog:createSubcategory');
  }
}

export async function updateSubcategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateSubcategorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const { brand_assignments, brand_ids, ...scalarData } = parsed.data;
    const assignments = normalizeBrandAssignments(brand_assignments, brand_ids);

    if (await isDbLive()) {
      const existingRows = await dbQuery<RowDataPacket[]>(`SELECT * FROM subcategories WHERE id = ? LIMIT 1`, [id]);
      if (existingRows.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'SUBCATEGORY_NOT_FOUND', message: 'Subcategory not found' } });
      }
      if (scalarData.category_id) {
        const catRows = await dbQuery<RowDataPacket[]>(`SELECT id FROM categories WHERE id = ? LIMIT 1`, [scalarData.category_id]);
        if (catRows.length === 0) {
          return res.status(404).json({ success: false, error: { code: 'CATEGORY_NOT_FOUND', message: 'Parent category not found' } });
        }
      }

      const updates: string[] = [];
      const params: any[] = [];
      Object.entries(scalarData).forEach(([key, val]) => {
        if (val !== undefined) {
          updates.push(`${key} = ?`);
          params.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
        }
      });
      if (updates.length > 0) {
        params.push(id);
        try {
          await dbExecute(`UPDATE subcategories SET ${updates.join(', ')} WHERE id = ?`, params);
        } catch (err: any) {
          if (err?.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
              success: false,
              error: { code: 'SUBCATEGORY_ALREADY_EXISTS', message: 'A subcategory with this name or slug already exists in this category.' },
            });
          }
          throw err;
        }
      }

      if (assignments !== undefined) {
        try {
          await replaceSubcategoryBrandsDb(id, assignments);
        } catch (err: any) {
          if (err?.statusCode) {
            return res.status(err.statusCode).json({ success: false, error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message } });
          }
          throw err;
        }
      }

      const updatedRows = await dbQuery<RowDataPacket[]>(`SELECT * FROM subcategories WHERE id = ? LIMIT 1`, [id]);
      const brands = (await fetchBrandsBySubcategoryDb(true)).get(id) || [];
      return res.json({
        success: true,
        data: { ...(updatedRows[0] || { id, ...scalarData }), brands, brand_ids: brands.map((b) => b.id) },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const idx = mockRepo.subcategories.findIndex((s) => String(s.id) === String(id));
    if (idx === -1) {
      return res.status(404).json({ success: false, error: { code: 'SUBCATEGORY_NOT_FOUND', message: 'Subcategory not found' } });
    }
    const nextSub = { ...mockRepo.subcategories[idx], ...scalarData };
    const dup = mockRepo.subcategories.some(
      (s, i) =>
        i !== idx &&
        String(s.category_id) === String(nextSub.category_id) &&
        ((scalarData.name && String(s.name || '').toLowerCase() === String(nextSub.name || '').toLowerCase()) ||
          (scalarData.slug && String(s.slug || '').toLowerCase() === String(nextSub.slug || '').toLowerCase()))
    );
    if (dup) {
      return res.status(409).json({
        success: false,
        error: { code: 'SUBCATEGORY_ALREADY_EXISTS', message: 'A subcategory with this name or slug already exists in this category.' },
      });
    }
    mockRepo.subcategories[idx] = nextSub;
    if (assignments !== undefined) {
      try {
        replaceSubcategoryBrandsMock(id, assignments);
      } catch (err: any) {
        if (err?.statusCode) {
          return res.status(err.statusCode).json({ success: false, error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message } });
        }
        throw err;
      }
    }
    const brands = buildBrandsBySubcategoryMock(true).get(id) || [];
    return res.json({
      success: true,
      data: { ...nextSub, brands, brand_ids: brands.map((b) => b.id) },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'SUBCATEGORY_UPDATE_ERROR', 'Catalog:updateSubcategory');
  }
}

export async function updateSubcategoryBrands(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = putSubcategoryBrandsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const assignments = normalizeBrandAssignments(parsed.data.brands) || [];

    if (await isDbLive()) {
      const existing = await dbQuery<RowDataPacket[]>(`SELECT id FROM subcategories WHERE id = ? LIMIT 1`, [id]);
      if (existing.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'SUBCATEGORY_NOT_FOUND', message: 'Subcategory not found' } });
      }
      try {
        await replaceSubcategoryBrandsDb(id, assignments);
      } catch (err: any) {
        if (err?.statusCode) {
          return res.status(err.statusCode).json({ success: false, error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message } });
        }
        throw err;
      }
      const brands = (await fetchBrandsBySubcategoryDb(true)).get(id) || [];
      return res.json({ success: true, data: { id, brands, brand_ids: brands.map((b) => b.id) } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const sub = mockRepo.subcategories.find((s) => String(s.id) === String(id));
    if (!sub) {
      return res.status(404).json({ success: false, error: { code: 'SUBCATEGORY_NOT_FOUND', message: 'Subcategory not found' } });
    }
    try {
      replaceSubcategoryBrandsMock(id, assignments);
    } catch (err: any) {
      if (err?.statusCode) {
        return res.status(err.statusCode).json({ success: false, error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message } });
      }
      throw err;
    }
    const brands = buildBrandsBySubcategoryMock(true).get(id) || [];
    return res.json({ success: true, data: { id, brands, brand_ids: brands.map((b) => b.id) } });
  } catch (error: any) {
    return handleControllerError(res, error, 'SUBCATEGORY_BRANDS_UPDATE_ERROR', 'Catalog:updateSubcategoryBrands');
  }
}

export async function deleteSubcategory(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const result = (await dbExecute(`DELETE FROM subcategories WHERE id = ?`, [id])) as ResultSetHeader;
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, error: { code: 'SUBCATEGORY_NOT_FOUND', message: 'Subcategory not found' } });
      }
      return res.json({ success: true, data: { id, deleted: true } });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const before = mockRepo.subcategories.length;
    mockRepo.subcategories = mockRepo.subcategories.filter((s) => String(s.id) !== String(id));
    if (mockRepo.subcategories.length === before) {
      return res.status(404).json({ success: false, error: { code: 'SUBCATEGORY_NOT_FOUND', message: 'Subcategory not found' } });
    }
    mockRepo.subcategoryBrands = (mockRepo.subcategoryBrands || []).filter(
      (sb) => String(sb.subcategory_id) !== String(id)
    );
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'SUBCATEGORY_DELETE_ERROR', 'Catalog:deleteSubcategory');
  }
}

// =============================================================
// BRANDS CONTROLLER
// =============================================================

async function syncBrandSubcategoriesOnConn(
  conn: any,
  brandId: string,
  subcategoryIds: string[]
) {
  const uniqueSubIds = Array.from(
    new Set(subcategoryIds.map((s) => String(s || '').trim()).filter(Boolean))
  );
  if (uniqueSubIds.length > 0) {
    const placeholders = uniqueSubIds.map(() => '?').join(',');
    const [existingSubs] = await conn.execute(
      `SELECT id FROM subcategories WHERE id IN (${placeholders})`,
      uniqueSubIds
    );
    const validSet = new Set((existingSubs as RowDataPacket[]).map((s) => String(s.id)));
    const invalidSub = uniqueSubIds.find((id) => !validSet.has(id));
    if (invalidSub) {
      const err: any = new Error(`Subcategory "${invalidSub}" does not exist.`);
      err.statusCode = 400;
      err.errorCode = 'INVALID_SUBCATEGORY_ID';
      throw err;
    }
  }

  const [existingLinks] = await conn.execute(
    `SELECT subcategory_id FROM subcategory_brands WHERE brand_id = ?`,
    [brandId]
  );
  const existingSet = new Set(
    (existingLinks as RowDataPacket[]).map((r) => String(r.subcategory_id))
  );
  const targetSet = new Set(uniqueSubIds);

  for (const oldSubId of existingSet) {
    if (!targetSet.has(oldSubId)) {
      await conn.execute(
        `DELETE FROM subcategory_brands WHERE brand_id = ? AND subcategory_id = ?`,
        [brandId, oldSubId]
      );
    }
  }

  for (const subId of uniqueSubIds) {
    if (!existingSet.has(subId)) {
      const [maxRows] = await conn.execute(
        `SELECT COALESCE(MAX(display_order), 0) AS max_ord FROM subcategory_brands WHERE subcategory_id = ?`,
        [subId]
      );
      const nextOrd = Number((maxRows as RowDataPacket[])[0]?.max_ord || 0) + 1;
      await conn.execute(
        `INSERT INTO subcategory_brands (subcategory_id, brand_id, display_order, enabled) VALUES (?, ?, ?, 1)`,
        [subId, brandId, nextOrd]
      );
    }
  }
}

async function syncBrandSubcategoriesDb(brandId: string, subcategoryIds: string[]) {
  await withTransaction(async (conn) => {
    await syncBrandSubcategoriesOnConn(conn, brandId, subcategoryIds);
  });
}

function syncBrandSubcategoriesMock(brandId: string, subcategoryIds: string[]) {
  const uniqueSubIds = Array.from(new Set(subcategoryIds.map((s) => String(s || '').trim()).filter(Boolean)));
  const validSubs = new Set(mockRepo.subcategories.map((s) => String(s.id)));
  const invalidSub = uniqueSubIds.find((id) => !validSubs.has(id));
  if (invalidSub) {
    const err: any = new Error(`Subcategory "${invalidSub}" does not exist.`);
    err.statusCode = 400;
    err.errorCode = 'INVALID_SUBCATEGORY_ID';
    throw err;
  }

  const targetSet = new Set(uniqueSubIds);
  const existingSet = new Set(
    (mockRepo.subcategoryBrands || [])
      .filter((sb) => String(sb.brand_id) === String(brandId))
      .map((sb) => String(sb.subcategory_id))
  );

  mockRepo.subcategoryBrands = (mockRepo.subcategoryBrands || []).filter(
    (sb) => !(String(sb.brand_id) === String(brandId) && !targetSet.has(String(sb.subcategory_id)))
  );

  for (const subId of uniqueSubIds) {
    if (!existingSet.has(subId)) {
      const currentMax = (mockRepo.subcategoryBrands || [])
        .filter((sb) => String(sb.subcategory_id) === subId)
        .reduce((acc, sb) => Math.max(acc, Number(sb.display_order || 0)), 0);
      mockRepo.subcategoryBrands.push({
        subcategory_id: subId,
        brand_id: String(brandId),
        display_order: currentMax + 1,
        enabled: true,
      });
    }
  }
}

export async function getBrands(req: Request, res: Response) {
  try {
    const includeDisabled = isAdminIncludeDisabled(req);
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM brands ${includeDisabled ? '' : 'WHERE enabled = 1'} ORDER BY display_order ASC, name ASC`
      );
      let linkRows: RowDataPacket[] = [];
      try {
        linkRows = await dbQuery<RowDataPacket[]>(
          `SELECT subcategory_id, brand_id FROM subcategory_brands ${includeDisabled ? '' : 'WHERE enabled = 1'}`
        );
      } catch (err: any) {
        if (err?.code !== 'ER_NO_SUCH_TABLE') throw err;
      }
      const subsByBrand = new Map<string, string[]>();
      for (const lr of linkRows) {
        const bid = String(lr.brand_id);
        const list = subsByBrand.get(bid) || [];
        list.push(String(lr.subcategory_id));
        subsByBrand.set(bid, list);
      }
      for (const row of rows) {
        row.subcategory_ids = subsByBrand.get(String(row.id)) || [];
      }
      return res.json({ success: true, data: rows });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const subsByBrand = new Map<string, string[]>();
    for (const sb of mockRepo.subcategoryBrands || []) {
      if (!includeDisabled && sb.enabled === false) continue;
      const bid = String(sb.brand_id);
      const list = subsByBrand.get(bid) || [];
      list.push(String(sb.subcategory_id));
      subsByBrand.set(bid, list);
    }
    const list = mockRepo.brands
      .filter((b) => includeDisabled || (b.enabled !== false && b.enabled !== 0))
      .sort(
        (a, b) =>
          Number(a.display_order ?? a.order ?? 0) - Number(b.display_order ?? b.order ?? 0) ||
          String(a.name || '').localeCompare(String(b.name || ''))
      )
      .map((b) => ({
        ...b,
        subcategory_ids: subsByBrand.get(String(b.id)) || [],
      }));
    return res.json({ success: true, data: list });
  } catch (error: any) {
    return handleControllerError(res, error, 'BRANDS_FETCH_ERROR', 'Catalog:getBrands');
  }
}

export async function createBrand(req: Request, res: Response) {
  try {
    const parsed = createBrandSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const { subcategory_ids, ...data } = parsed.data;
    const id = `brd-${crypto.randomUUID().slice(0, 8)}`;
    const slug = (data.slug || slugifyText(data.name, 'brand')).slice(0, 160);
    const effectivePublicId = reconcilePublicIdMetadata({
      nextUrl: data.logo_url,
      incomingPublicId: data.cloudinary_public_id,
    });

    if (await isDbLive()) {
      try {
        await withLockedImageMutation(
          [{ url: data.logo_url, publicId: effectivePublicId }],
          async (conn) => {
            await conn.execute(
              `INSERT INTO brands (id, slug, name, name_bn, tagline, tagline_bn, category_label, popular_item, popular_item_bn, logo_url, cloudinary_public_id, color, display_order, enabled)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                id,
                slug,
                data.name,
                data.name_bn || null,
                data.tagline || null,
                data.tagline_bn || null,
                data.category_label || null,
                data.popular_item || null,
                data.popular_item_bn || null,
                data.logo_url,
                effectivePublicId,
                data.color,
                data.display_order,
                data.enabled ? 1 : 0,
              ]
            );

            if (subcategory_ids !== undefined) {
              await syncBrandSubcategoriesOnConn(conn, id, subcategory_ids);
            }
          }
        );
      } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({
            success: false,
            error: { code: 'BRAND_ALREADY_EXISTS', message: 'A brand with this name or slug already exists.' },
          });
        }
        if (err?.statusCode) {
          return res.status(err.statusCode).json({
            success: false,
            error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message },
          });
        }
        throw err;
      }

      return res.status(201).json({
        success: true,
        data: {
          id,
          ...data,
          cloudinary_public_id: effectivePublicId,
          slug,
          subcategory_ids: subcategory_ids || [],
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const dup = mockRepo.brands.some(
      (b) =>
        String(b.name || '').toLowerCase() === data.name.toLowerCase() ||
        String(b.slug || '').toLowerCase() === slug.toLowerCase()
    );
    if (dup) {
      return res.status(409).json({
        success: false,
        error: { code: 'BRAND_ALREADY_EXISTS', message: 'A brand with this name or slug already exists.' },
      });
    }
    const incomingKeys = resolveCandidateAssets([
      { url: data.logo_url, publicId: effectivePublicId },
    ]).map((a) => a.canonicalKey);
    const newBrand = await withInProcessImageLocks(incomingKeys, async () => {
      const created = {
        id,
        ...data,
        cloudinary_public_id: effectivePublicId,
        slug,
        logo: data.logo_url,
        order: data.display_order,
      };
      mockRepo.brands.push(created);
      if (subcategory_ids !== undefined) {
        try {
          syncBrandSubcategoriesMock(id, subcategory_ids);
        } catch (err: any) {
          mockRepo.brands = mockRepo.brands.filter((b) => b.id !== id);
          throw err;
        }
      }
      return created;
    });
    return res.status(201).json({ success: true, data: { ...newBrand, subcategory_ids: subcategory_ids || [] } });
  } catch (error: any) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.errorCode || 'VALIDATION_ERROR', message: error.message } });
    }
    return handleControllerError(res, error, 'BRAND_CREATE_ERROR', 'Catalog:createBrand');
  }
}

export async function updateBrand(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateBrandSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const { subcategory_ids, ...data } = parsed.data;

    if (await isDbLive()) {
      let txResult: { found: boolean; removedAssets: any[] };
      try {
        txResult = await withLockedImageMutation(
          [{ url: data.logo_url, publicId: data.cloudinary_public_id }],
          async (conn) => {
            const [existingRows] = await conn.execute<RowDataPacket[]>(
              `SELECT id, logo_url, cloudinary_public_id FROM brands WHERE id = ? LIMIT 1 FOR UPDATE`,
              [id]
            );
            if (existingRows.length === 0) {
              return { found: false, removedAssets: [] };
            }
            const existing = existingRows[0];

            const effectiveData: Record<string, any> = { ...data };
            if (data.logo_url !== undefined || data.cloudinary_public_id !== undefined) {
              effectiveData.cloudinary_public_id = reconcilePublicIdMetadata({
                nextUrl: data.logo_url,
                incomingPublicId: data.cloudinary_public_id,
                existingUrl: existing.logo_url,
                existingPublicId: existing.cloudinary_public_id,
              });
            }

            const updates: string[] = [];
            const params: any[] = [];
            Object.entries(effectiveData).forEach(([key, val]) => {
              if (val !== undefined) {
                updates.push(`${key} = ?`);
                params.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
              }
            });
            if (updates.length > 0) {
              params.push(id);
              await conn.execute(`UPDATE brands SET ${updates.join(', ')} WHERE id = ?`, params);
            }

            if (subcategory_ids !== undefined) {
              await syncBrandSubcategoriesOnConn(conn, id, subcategory_ids);
            }

            const nextUrl = data.logo_url !== undefined ? data.logo_url : existing.logo_url;
            const nextPublicId =
              effectiveData.cloudinary_public_id !== undefined
                ? effectiveData.cloudinary_public_id
                : existing.cloudinary_public_id;
            const removedAssets = diffRemovedAssets(
              [{ url: existing.logo_url, publicId: existing.cloudinary_public_id }],
              [{ url: nextUrl, publicId: nextPublicId }]
            );
            return { found: true, removedAssets };
          }
        );
      } catch (err: any) {
        if (err?.code === 'ER_DUP_ENTRY') {
          return res.status(409).json({
            success: false,
            error: { code: 'BRAND_ALREADY_EXISTS', message: 'A brand with this name or slug already exists.' },
          });
        }
        if (err?.statusCode) {
          return res.status(err.statusCode).json({
            success: false,
            error: { code: err.errorCode || 'VALIDATION_ERROR', message: err.message },
          });
        }
        throw err;
      }

      if (!txResult.found) {
        return res.status(404).json({ success: false, error: { code: 'BRAND_NOT_FOUND', message: 'Brand not found' } });
      }

      if (txResult.removedAssets.length > 0) {
        await deleteImagesIfUnreferenced(txResult.removedAssets);
      }

      const updatedRows = await dbQuery<RowDataPacket[]>(`SELECT * FROM brands WHERE id = ? LIMIT 1`, [id]);
      const linkRows = await dbQuery<RowDataPacket[]>(
        `SELECT subcategory_id FROM subcategory_brands WHERE brand_id = ?`,
        [id]
      );
      return res.json({
        success: true,
        data: {
          ...(updatedRows[0] || { id, ...data }),
          subcategory_ids: linkRows.map((lr) => String(lr.subcategory_id)),
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = resolveCandidateAssets([
      { url: data.logo_url, publicId: data.cloudinary_public_id },
    ]).map((a) => a.canonicalKey);

    const mockResult = await withInProcessImageLocks(incomingKeys, async () => {
      const idx = mockRepo.brands.findIndex((b) => String(b.id) === String(id));
      if (idx === -1) {
        return { found: false as const, nextBrand: null as any, removedAssets: [] as any[] };
      }

      const existing = mockRepo.brands[idx];
      const prevUrl = existing.logo_url ?? existing.logo ?? null;
      const prevPublicId = existing.cloudinary_public_id ?? null;

      const effectiveCloudinaryId =
        data.logo_url !== undefined || data.cloudinary_public_id !== undefined
          ? reconcilePublicIdMetadata({
              nextUrl: data.logo_url,
              incomingPublicId: data.cloudinary_public_id,
              existingUrl: prevUrl,
              existingPublicId: prevPublicId,
            })
          : prevPublicId;

      if (subcategory_ids !== undefined) {
        syncBrandSubcategoriesMock(id, subcategory_ids);
      }

      const nextBrand = {
        ...existing,
        ...data,
        cloudinary_public_id: effectiveCloudinaryId,
        ...(data.logo_url !== undefined ? { logo: data.logo_url } : {}),
        ...(data.display_order !== undefined ? { order: data.display_order } : {}),
      };
      mockRepo.brands[idx] = nextBrand;

      const nextUrl = data.logo_url !== undefined ? data.logo_url : prevUrl;
      const removedAssets = diffRemovedAssets(
        [{ url: prevUrl, publicId: prevPublicId }],
        [{ url: nextUrl, publicId: effectiveCloudinaryId }]
      );
      return { found: true as const, nextBrand, removedAssets };
    });

    if (!mockResult.found) {
      return res.status(404).json({ success: false, error: { code: 'BRAND_NOT_FOUND', message: 'Brand not found' } });
    }
    if (mockResult.removedAssets.length > 0) {
      await deleteImagesIfUnreferenced(mockResult.removedAssets, { dbMode: 'mock' });
    }
    const linkedSubs = (mockRepo.subcategoryBrands || [])
      .filter((sb) => String(sb.brand_id) === String(id))
      .map((sb) => String(sb.subcategory_id));
    return res.json({ success: true, data: { ...mockResult.nextBrand, subcategory_ids: linkedSubs } });
  } catch (error: any) {
    if (error?.statusCode) {
      return res.status(error.statusCode).json({ success: false, error: { code: error.errorCode || 'VALIDATION_ERROR', message: error.message } });
    }
    return handleControllerError(res, error, 'BRAND_UPDATE_ERROR', 'Catalog:updateBrand');
  }
}

export async function deleteBrand(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const removedRow = await withTransaction(async (conn) => {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, logo_url, cloudinary_public_id FROM brands WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (existingRows.length === 0) {
          return null;
        }
        await conn.execute(`DELETE FROM brands WHERE id = ?`, [id]);
        return existingRows[0];
      });
      if (!removedRow) {
        return res.status(404).json({ success: false, error: { code: 'BRAND_NOT_FOUND', message: 'Brand not found' } });
      }
      await deleteImagesIfUnreferenced([
        { url: removedRow.logo_url, publicId: removedRow.cloudinary_public_id },
      ]);
      return res.json({ success: true, data: { id, deleted: true } });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const existing = mockRepo.brands.find((b) => String(b.id) === String(id));
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'BRAND_NOT_FOUND', message: 'Brand not found' } });
    }
    mockRepo.brands = mockRepo.brands.filter((b) => String(b.id) !== String(id));
    mockRepo.subcategoryBrands = (mockRepo.subcategoryBrands || []).filter(
      (sb) => String(sb.brand_id) !== String(id)
    );
    await deleteImagesIfUnreferenced(
      [{ url: existing.logo_url ?? existing.logo, publicId: existing.cloudinary_public_id }],
      { dbMode: 'mock' }
    );
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'BRAND_DELETE_ERROR', 'Catalog:deleteBrand');
  }
}

// =============================================================
// INVENTORY CONTROLLER
// =============================================================

export async function getInventory(req: Request, res: Response) {
  try {
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT i.*,
                COALESCE(i.reserved_qty, 0) AS reserved_qty,
                GREATEST(0, COALESCE(i.stock_qty, 0) - COALESCE(i.reserved_qty, 0)) AS available_qty,
                (GREATEST(0, COALESCE(i.stock_qty, 0) - COALESCE(i.reserved_qty, 0)) <= COALESCE(i.low_stock_threshold, 5)) AS is_low_stock,
                p.name AS product_name, p.sku AS product_sku, p.price, p.status AS product_status, p.primary_image_url
         FROM inventory i
         JOIN products p ON i.product_id = p.id
         ORDER BY available_qty ASC, i.stock_qty ASC`
      );
      return res.json({ success: true, data: rows });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const invList = Object.entries(mockRepo.inventory).map(([prodId, val]) => {
      const prod = mockRepo.products.find((p) => p.id === prodId) || {};
      const reservedQty = Number((val as any).reserved_qty || 0);
      const availableQty = Math.max(0, Number(val.stock_qty || 0) - reservedQty);
      return {
        id: `inv-${prodId}`,
        product_id: prodId,
        stock_qty: val.stock_qty,
        reserved_qty: reservedQty,
        available_qty: availableQty,
        low_stock_threshold: val.low_stock_threshold,
        is_low_stock: availableQty <= val.low_stock_threshold,
        product_name: prod.name || prodId,
        product_sku: prod.sku || '',
        price: prod.price || 0,
        product_status: prod.status || 'Active',
        primary_image_url: prod.primary_image_url || prod.image || '',
      };
    });

    return res.json({ success: true, data: invList });
  } catch (error: any) {
    return handleControllerError(res, error, 'INVENTORY_FETCH_ERROR', 'Catalog:getInventory');
  }
}

export async function updateInventory(req: Request, res: Response) {
  try {
    const { productId } = req.params;
    const parsed = updateInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const { stock_qty, reserved_qty, low_stock_threshold } = parsed.data;

    if (await isDbLive()) {
      const existingProd = await dbQuery<RowDataPacket[]>(`SELECT id FROM products WHERE id = ? LIMIT 1`, [productId]);
      if (existingProd.length === 0) {
        return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
      }
      if (reserved_qty !== undefined) {
        await dbExecute(
          `INSERT INTO inventory (id, product_id, stock_qty, reserved_qty, low_stock_threshold)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE stock_qty = VALUES(stock_qty), reserved_qty = VALUES(reserved_qty), low_stock_threshold = VALUES(low_stock_threshold)`,
          [`inv-${crypto.randomUUID().slice(0, 12)}`, productId, stock_qty, reserved_qty, low_stock_threshold]
        );
      } else {
        await dbExecute(
          `INSERT INTO inventory (id, product_id, stock_qty, low_stock_threshold)
           VALUES (?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE stock_qty = VALUES(stock_qty), low_stock_threshold = VALUES(low_stock_threshold)`,
          [`inv-${crypto.randomUUID().slice(0, 12)}`, productId, stock_qty, low_stock_threshold]
        );
      }
      const updatedRows = await dbQuery<RowDataPacket[]>(
        `SELECT product_id, stock_qty, COALESCE(reserved_qty, 0) AS reserved_qty,
                GREATEST(0, COALESCE(stock_qty, 0) - COALESCE(reserved_qty, 0)) AS available_qty,
                low_stock_threshold
         FROM inventory WHERE product_id = ? LIMIT 1`,
        [productId]
      );
      const inv = updatedRows[0] || {
        product_id: productId,
        stock_qty,
        reserved_qty: reserved_qty ?? 0,
        available_qty: Math.max(0, stock_qty - (reserved_qty ?? 0)),
        low_stock_threshold,
      };
      return res.json({ success: true, data: inv });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    const prod = mockRepo.products.find((p) => p.id === productId);
    if (!prod) {
      return res.status(404).json({ success: false, error: { code: 'PRODUCT_NOT_FOUND', message: 'Product not found' } });
    }
    const prevReserved = Number((mockRepo.inventory[productId] as any)?.reserved_qty || 0);
    const nextReserved = reserved_qty !== undefined ? reserved_qty : prevReserved;
    mockRepo.inventory[productId] = { stock_qty, low_stock_threshold, ...(nextReserved ? { reserved_qty: nextReserved } : {}) } as any;
    prod.stock = stock_qty;

    return res.json({
      success: true,
      data: {
        product_id: productId,
        stock_qty,
        reserved_qty: nextReserved,
        available_qty: Math.max(0, stock_qty - nextReserved),
        low_stock_threshold,
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'INVENTORY_UPDATE_ERROR', 'Catalog:updateInventory');
  }
}

// Measurement Units
export async function getUnits(req: Request, res: Response) {
  try {
    if (await isDbLive()) {
      const includeDisabled = isAdminIncludeDisabled(req);
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM measurement_units ${includeDisabled ? '' : 'WHERE enabled = 1'} ORDER BY display_order ASC`
      );
      return res.json({ success: true, data: rows });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: mockRepo.measurementUnits });
  } catch (error: any) {
    return handleControllerError(res, error, 'UNITS_FETCH_ERROR', 'Catalog:getUnits');
  }
}

export async function createUnit(req: Request, res: Response) {
  try {
    const parsed = createUnitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;
    const id = `unit-${crypto.randomUUID().slice(0, 8)}`;

    if (await isDbLive()) {
      await dbExecute(
        `INSERT INTO measurement_units (id, name, name_bn, display_order, enabled) VALUES (?, ?, ?, ?, ?)`,
        [id, data.name, data.name_bn || null, data.display_order, data.enabled ? 1 : 0]
      );
      return res.status(201).json({ success: true, data: { id, ...data } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const newUnit = { id, ...data };
    mockRepo.measurementUnits.push(newUnit);
    return res.status(201).json({ success: true, data: newUnit });
  } catch (error: any) {
    return handleControllerError(res, error, 'UNIT_CREATE_ERROR', 'Catalog:createUnit');
  }
}

export async function updateUnit(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateUnitSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;

    if (await isDbLive()) {
      const updates: string[] = [];
      const params: any[] = [];
      Object.entries(data).forEach(([key, val]) => {
        if (val !== undefined) {
          updates.push(`${key} = ?`);
          params.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
        }
      });
      if (updates.length > 0) {
        params.push(id);
        const result = (await dbExecute(`UPDATE measurement_units SET ${updates.join(', ')} WHERE id = ?`, params)) as ResultSetHeader;
        if (result.affectedRows === 0) {
          return res.status(404).json({ success: false, error: { code: 'UNIT_NOT_FOUND', message: 'Measurement unit not found' } });
        }
      } else {
        const existing = await dbQuery<RowDataPacket[]>(`SELECT id FROM measurement_units WHERE id = ? LIMIT 1`, [id]);
        if (existing.length === 0) {
          return res.status(404).json({ success: false, error: { code: 'UNIT_NOT_FOUND', message: 'Measurement unit not found' } });
        }
      }
      return res.json({ success: true, data: { id, ...data } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const idx = mockRepo.measurementUnits.findIndex((u) => String(u.id) === String(id));
    if (idx !== -1) {
      mockRepo.measurementUnits[idx] = { ...mockRepo.measurementUnits[idx], ...data };
      return res.json({ success: true, data: mockRepo.measurementUnits[idx] });
    }
    return res.status(404).json({ success: false, error: { code: 'UNIT_NOT_FOUND', message: 'Measurement unit not found' } });
  } catch (error: any) {
    return handleControllerError(res, error, 'UNIT_UPDATE_ERROR', 'Catalog:updateUnit');
  }
}

export async function deleteUnit(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const result = (await dbExecute(`DELETE FROM measurement_units WHERE id = ?`, [id])) as ResultSetHeader;
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, error: { code: 'UNIT_NOT_FOUND', message: 'Measurement unit not found' } });
      }
      return res.json({ success: true, data: { id, deleted: true } });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const before = mockRepo.measurementUnits.length;
    mockRepo.measurementUnits = mockRepo.measurementUnits.filter((u) => String(u.id) !== String(id));
    if (mockRepo.measurementUnits.length === before) {
      return res.status(404).json({ success: false, error: { code: 'UNIT_NOT_FOUND', message: 'Measurement unit not found' } });
    }
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'UNIT_DELETE_ERROR', 'Catalog:deleteUnit');
  }
}
