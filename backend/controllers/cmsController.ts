import { Request, Response } from 'express';
import crypto from 'node:crypto';
import { RowDataPacket } from 'mysql2/promise';
import { dbQuery, dbExecute, withTransaction } from '../config/db.ts';
import {
  deliveryAreaSchema,
  updateDeliveryAreaSchema,
  createCouponSchema,
  updateCouponSchema,
  bannerSchema,
  updateBannerSchema,
  testimonialSchema,
  updateTestimonialSchema,
  ALLOWED_SETTING_KEYS,
  SENSITIVE_SETTING_KEY_PATTERN,
  isAllowedSettingKey,
  validateSettingConfigForKey,
} from '../validators/domainValidators.ts';
import { isMockDataEnabled } from '../config/env.ts';
import { mockRepo } from '../services/mockRepository.ts';
import { reconcilePublicIdMetadata } from '../services/storageService.ts';
import {
  collectManagedAssetsFromSettingConfig,
  deleteImagesIfUnreferenced,
  diffRemovedAssets,
  resolveCandidateAssets,
  withInProcessImageLocks,
  withLockedImageMutation,
} from '../services/imageLifecycleService.ts';
import { isDbLive, sendDbUnavailable, handleControllerError } from '../utils/controllerError.ts';

function isAdminIncludeDisabled(req: Request): boolean {
  const wantsAll = req.query.includeDisabled === '1' || req.query.includeDisabled === 'true';
  const isAdmin = Boolean(req.user?.roles?.some((r) => r === 'admin' || r === 'super_admin'));
  return wantsAll && isAdmin;
}

function toMysqlDatetime(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

// =============================================================
// DELIVERY AREAS
// =============================================================

function normalizeDeliveryAreaRow(row: any) {
  if (!row) return row;
  const charge = Number(row.shipping_charge ?? row.shippingCharge ?? 0);
  return {
    ...row,
    shipping_charge: Number.isFinite(charge) ? Math.round(charge * 100) / 100 : 0,
    active: row.active === undefined ? true : Boolean(Number(row.active) !== 0 && row.active !== false),
  };
}

export async function getDeliveryAreas(req: Request, res: Response) {
  try {
    const includeDisabled = isAdminIncludeDisabled(req);
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM delivery_areas ${includeDisabled ? '' : 'WHERE active = 1'} ORDER BY shipping_charge ASC, name ASC`
      );
      return res.json({ success: true, data: rows.map(normalizeDeliveryAreaRow) });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const list = includeDisabled
      ? mockRepo.deliveryAreas
      : mockRepo.deliveryAreas.filter((d) => d.active !== false && Number(d.active ?? 1) !== 0);
    const sorted = [...list].sort(
      (a, b) => Number(a.shipping_charge ?? a.shippingCharge ?? 0) - Number(b.shipping_charge ?? b.shippingCharge ?? 0)
    );
    return res.json({ success: true, data: sorted.map(normalizeDeliveryAreaRow) });
  } catch (error: any) {
    return handleControllerError(res, error, 'DELIVERY_AREAS_ERROR', 'CMS:getDeliveryAreas');
  }
}

export async function getDeliveryAreaById(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const includeDisabled = isAdminIncludeDisabled(req);
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM delivery_areas WHERE id = ? ${includeDisabled ? '' : 'AND active = 1'} LIMIT 1`,
        [id]
      );
      if (rows.length === 0) {
        return res.status(404).json({
          success: false,
          error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found or inactive.' },
        });
      }
      return res.json({ success: true, data: normalizeDeliveryAreaRow(rows[0]) });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const area = mockRepo.deliveryAreas.find((d) => String(d.id) === String(id));
    const isActive = area && area.active !== false && Number(area.active ?? 1) !== 0;
    if (!area || (!includeDisabled && !isActive)) {
      return res.status(404).json({
        success: false,
        error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found or inactive.' },
      });
    }
    return res.json({ success: true, data: normalizeDeliveryAreaRow(area) });
  } catch (error: any) {
    return handleControllerError(res, error, 'DELIVERY_AREA_FETCH_ERROR', 'CMS:getDeliveryAreaById');
  }
}

export async function createDeliveryArea(req: Request, res: Response) {
  try {
    const parsed = deliveryAreaSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;
    const id = `area-${crypto.randomUUID().slice(0, 8)}`;

    if (await isDbLive()) {
      await dbExecute(
        `INSERT INTO delivery_areas (id, name, name_bn, shipping_charge, estimated_days, estimated_days_bn, active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, data.name, data.name_bn || null, data.shipping_charge, data.estimated_days || null, data.estimated_days_bn || null, data.active ? 1 : 0]
      );
      const rows = await dbQuery<RowDataPacket[]>(`SELECT * FROM delivery_areas WHERE id = ? LIMIT 1`, [id]);
      return res.status(201).json({ success: true, data: normalizeDeliveryAreaRow(rows[0] || { id, ...data }) });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    if (mockRepo.deliveryAreas.some((d) => String(d.name).trim().toLowerCase() === data.name.toLowerCase())) {
      return res.status(409).json({
        success: false,
        error: { code: 'DELIVERY_AREA_EXISTS', message: 'A delivery area with this name already exists.' },
      });
    }
    const newArea = normalizeDeliveryAreaRow({
      id,
      ...data,
      shippingCharge: data.shipping_charge,
      estimatedDays: data.estimated_days ?? undefined,
      estimatedDays_bn: data.estimated_days_bn ?? undefined,
    });
    mockRepo.deliveryAreas.push(newArea);
    return res.status(201).json({ success: true, data: newArea });
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: { code: 'DELIVERY_AREA_EXISTS', message: 'A delivery area with this name already exists.' },
      });
    }
    return handleControllerError(res, error, 'DELIVERY_AREA_CREATE_ERROR', 'CMS:createDeliveryArea');
  }
}

export async function updateDeliveryArea(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateDeliveryAreaSchema.safeParse(req.body);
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
        const result = await dbExecute(`UPDATE delivery_areas SET ${updates.join(', ')} WHERE id = ?`, params);
        if (result.affectedRows === 0) {
          return res.status(404).json({ success: false, error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found' } });
        }
      } else {
        const existing = await dbQuery<RowDataPacket[]>(`SELECT id FROM delivery_areas WHERE id = ? LIMIT 1`, [id]);
        if (existing.length === 0) {
          return res.status(404).json({ success: false, error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found' } });
        }
      }
      const rows = await dbQuery<RowDataPacket[]>(`SELECT * FROM delivery_areas WHERE id = ? LIMIT 1`, [id]);
      return res.json({ success: true, data: normalizeDeliveryAreaRow(rows[0] || { id, ...data }) });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const idx = mockRepo.deliveryAreas.findIndex((d) => String(d.id) === String(id));
    if (idx !== -1) {
      if (
        data.name !== undefined &&
        mockRepo.deliveryAreas.some(
          (d, i) => i !== idx && String(d.name).trim().toLowerCase() === data.name!.toLowerCase()
        )
      ) {
        return res.status(409).json({
          success: false,
          error: { code: 'DELIVERY_AREA_EXISTS', message: 'A delivery area with this name already exists.' },
        });
      }
      mockRepo.deliveryAreas[idx] = normalizeDeliveryAreaRow({
        ...mockRepo.deliveryAreas[idx],
        ...data,
        ...(data.shipping_charge !== undefined ? { shippingCharge: data.shipping_charge } : {}),
        ...(data.estimated_days !== undefined ? { estimatedDays: data.estimated_days } : {}),
        ...(data.estimated_days_bn !== undefined ? { estimatedDays_bn: data.estimated_days_bn } : {}),
      });
      return res.json({ success: true, data: mockRepo.deliveryAreas[idx] });
    }
    return res.status(404).json({ success: false, error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found' } });
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        success: false,
        error: { code: 'DELIVERY_AREA_EXISTS', message: 'A delivery area with this name already exists.' },
      });
    }
    return handleControllerError(res, error, 'DELIVERY_AREA_UPDATE_ERROR', 'CMS:updateDeliveryArea');
  }
}

export async function deleteDeliveryArea(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const result = await dbExecute(`DELETE FROM delivery_areas WHERE id = ?`, [id]);
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found' } });
      }
      return res.json({ success: true, data: { id, deleted: true } });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const before = mockRepo.deliveryAreas.length;
    mockRepo.deliveryAreas = mockRepo.deliveryAreas.filter((d) => String(d.id) !== String(id));
    if (mockRepo.deliveryAreas.length === before) {
      return res.status(404).json({ success: false, error: { code: 'DELIVERY_AREA_NOT_FOUND', message: 'Delivery area not found' } });
    }
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'DELIVERY_AREA_DELETE_ERROR', 'CMS:deleteDeliveryArea');
  }
}

// =============================================================
// COUPONS
// =============================================================

export async function getCoupons(req: Request, res: Response) {
  try {
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(`SELECT * FROM coupons ORDER BY created_at DESC`);
      return res.json({ success: true, data: rows });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: mockRepo.coupons });
  } catch (error: any) {
    return handleControllerError(res, error, 'COUPONS_FETCH_ERROR', 'CMS:getCoupons');
  }
}

export async function createCoupon(req: Request, res: Response) {
  try {
    const parsed = createCouponSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;
    const id = `coup-${crypto.randomUUID().slice(0, 8)}`;
    const normalizedCode = data.code.toUpperCase();
    const validFrom = toMysqlDatetime(data.valid_from);
    const effectiveEnd = toMysqlDatetime(data.valid_until ?? data.expires_at);

    if (await isDbLive()) {
      await dbExecute(
        `INSERT INTO coupons (id, code, description, discount_type, discount_value, min_order_amount, max_discount_amount, usage_limit, valid_from, valid_until, expires_at, enabled)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          normalizedCode,
          data.description || null,
          data.discount_type,
          data.discount_value,
          data.min_order_amount,
          data.max_discount_amount ?? null,
          data.usage_limit,
          validFrom,
          effectiveEnd,
          effectiveEnd,
          data.enabled ? 1 : 0,
        ]
      );
      return res.status(201).json({
        success: true,
        data: {
          id,
          ...data,
          code: normalizedCode,
          valid_from: validFrom,
          valid_until: effectiveEnd,
          expires_at: effectiveEnd,
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const newCoupon = {
      id,
      ...data,
      code: normalizedCode,
      valid_from: validFrom,
      valid_until: effectiveEnd,
      expires_at: effectiveEnd,
      used_count: 0,
    };
    mockRepo.coupons.push(newCoupon);
    return res.status(201).json({ success: true, data: newCoupon });
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, error: { code: 'COUPON_EXISTS', message: 'A coupon with this code already exists.' } });
    }
    return handleControllerError(res, error, 'COUPON_CREATE_ERROR', 'CMS:createCoupon');
  }
}

export async function updateCoupon(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateCouponSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;
    const normalizedPayload: Record<string, any> = { ...data };
    if (data.code !== undefined) {
      normalizedPayload.code = data.code.toUpperCase();
    }
    if (data.valid_from !== undefined) {
      normalizedPayload.valid_from = toMysqlDatetime(data.valid_from);
    }
    if (data.valid_until !== undefined || data.expires_at !== undefined) {
      const syncedEnd = toMysqlDatetime(data.valid_until ?? data.expires_at);
      normalizedPayload.valid_until = syncedEnd;
      normalizedPayload.expires_at = syncedEnd;
    }

    if (await isDbLive()) {
      const updates: string[] = [];
      const params: any[] = [];
      Object.entries(normalizedPayload).forEach(([key, val]) => {
        if (val !== undefined) {
          updates.push(`${key} = ?`);
          params.push(typeof val === 'boolean' ? (val ? 1 : 0) : val);
        }
      });
      if (updates.length > 0) {
        params.push(id);
        const result = await dbExecute(`UPDATE coupons SET ${updates.join(', ')} WHERE id = ?`, params);
        if (result.affectedRows === 0) {
          return res.status(404).json({ success: false, error: { code: 'COUPON_NOT_FOUND', message: 'Coupon not found' } });
        }
      } else {
        const existing = await dbQuery<RowDataPacket[]>(`SELECT id FROM coupons WHERE id = ? LIMIT 1`, [id]);
        if (existing.length === 0) {
          return res.status(404).json({ success: false, error: { code: 'COUPON_NOT_FOUND', message: 'Coupon not found' } });
        }
      }
      return res.json({ success: true, data: { id, ...normalizedPayload } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const idx = mockRepo.coupons.findIndex((c) => String(c.id) === String(id));
    if (idx !== -1) {
      mockRepo.coupons[idx] = {
        ...mockRepo.coupons[idx],
        ...normalizedPayload,
      };
      return res.json({ success: true, data: mockRepo.coupons[idx] });
    }
    return res.status(404).json({ success: false, error: { code: 'COUPON_NOT_FOUND', message: 'Coupon not found' } });
  } catch (error: any) {
    if (error?.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ success: false, error: { code: 'COUPON_EXISTS', message: 'A coupon with this code already exists.' } });
    }
    return handleControllerError(res, error, 'COUPON_UPDATE_ERROR', 'CMS:updateCoupon');
  }
}

export async function deleteCoupon(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const result = await dbExecute(`DELETE FROM coupons WHERE id = ?`, [id]);
      if (result.affectedRows === 0) {
        return res.status(404).json({ success: false, error: { code: 'COUPON_NOT_FOUND', message: 'Coupon not found' } });
      }
      return res.json({ success: true, data: { id, deleted: true } });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const before = mockRepo.coupons.length;
    mockRepo.coupons = mockRepo.coupons.filter((c) => String(c.id) !== String(id));
    if (mockRepo.coupons.length === before) {
      return res.status(404).json({ success: false, error: { code: 'COUPON_NOT_FOUND', message: 'Coupon not found' } });
    }
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'COUPON_DELETE_ERROR', 'CMS:deleteCoupon');
  }
}

// =============================================================
// BANNERS (HERO SLIDES & PROMOTIONAL SLOTS)
// =============================================================

const POSITION_SORT_ORDER: Record<string, number> = {
  main_slider: 1,
  side_top: 2,
  side_bottom: 3,
};

function sortBannersList<T extends Record<string, any>>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const posA = POSITION_SORT_ORDER[String(a.position || 'main_slider')] ?? 9;
    const posB = POSITION_SORT_ORDER[String(b.position || 'main_slider')] ?? 9;
    if (posA !== posB) return posA - posB;
    const orderA = Number(a.display_order ?? a.order ?? 0);
    const orderB = Number(b.display_order ?? b.order ?? 0);
    if (orderA !== orderB) return orderA - orderB;
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
}

export async function getBanners(req: Request, res: Response) {
  try {
    const includeDisabled = isAdminIncludeDisabled(req);
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM banners
         ${includeDisabled ? '' : 'WHERE enabled = 1'}
         ORDER BY FIELD(position, 'main_slider', 'side_top', 'side_bottom'), display_order ASC, created_at ASC`
      );
      return res.json({ success: true, data: rows });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const filtered = includeDisabled
      ? mockRepo.banners
      : mockRepo.banners.filter((b) => b.enabled !== false && Number(b.enabled ?? 1) !== 0);
    return res.json({ success: true, data: sortBannersList(filtered) });
  } catch (error: any) {
    return handleControllerError(res, error, 'BANNERS_FETCH_ERROR', 'CMS:getBanners');
  }
}

export async function createBanner(req: Request, res: Response) {
  try {
    const parsed = bannerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid banner payload' },
      });
    }
    const data = parsed.data;
    const id = `ban-${crypto.randomUUID().slice(0, 8)}`;
    const effectivePublicId = reconcilePublicIdMetadata({
      nextUrl: data.image_url,
      incomingPublicId: data.cloudinary_public_id,
    });

    if (await isDbLive()) {
      await withLockedImageMutation(
        [{ url: data.image_url, publicId: effectivePublicId }],
        async (conn) => {
          await conn.execute(
            `INSERT INTO banners
             (id, title, title_bn, subtitle, subtitle_bn, badge_text, badge_text_bn,
              discount_text, discount_text_bn, button_text, button_text_bn, image_url,
              cloudinary_public_id, position, category_id, destination_url, open_in_new_tab,
              display_order, enabled)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              data.title,
              data.title_bn || null,
              data.subtitle || null,
              data.subtitle_bn || null,
              data.badge_text || null,
              data.badge_text_bn || null,
              data.discount_text || null,
              data.discount_text_bn || null,
              data.button_text || null,
              data.button_text_bn || null,
              data.image_url,
              effectivePublicId,
              data.position || 'main_slider',
              data.category_id || null,
              data.destination_url || null,
              data.open_in_new_tab ? 1 : 0,
              data.display_order,
              data.enabled ? 1 : 0,
            ]
          );
        }
      );
      const rows = await dbQuery<RowDataPacket[]>(`SELECT * FROM banners WHERE id = ? LIMIT 1`, [id]);
      return res.status(201).json({
        success: true,
        data: rows[0] || { id, ...data, cloudinary_public_id: effectivePublicId },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = resolveCandidateAssets([
      { url: data.image_url, publicId: effectivePublicId },
    ]).map((a) => a.canonicalKey);
    const newBanner = await withInProcessImageLocks(incomingKeys, async () => {
      const now = new Date().toISOString();
      const created = {
        id,
        ...data,
        cloudinary_public_id: effectivePublicId,
        image: data.image_url,
        order: data.display_order,
        categoryId: data.category_id || null,
        created_at: now,
        updated_at: now,
      };
      mockRepo.banners.push(created);
      return created;
    });
    return res.status(201).json({ success: true, data: newBanner });
  } catch (error: any) {
    return handleControllerError(res, error, 'BANNER_CREATE_ERROR', 'CMS:createBanner');
  }
}

export async function updateBanner(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateBannerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message || 'Invalid banner update payload' },
      });
    }
    const data = parsed.data;

    if (await isDbLive()) {
      const txResult = await withLockedImageMutation(
        [{ url: data.image_url, publicId: data.cloudinary_public_id }],
        async (conn) => {
          const [existingRows] = await conn.execute<RowDataPacket[]>(
            `SELECT id, image_url, cloudinary_public_id FROM banners WHERE id = ? LIMIT 1 FOR UPDATE`,
            [id]
          );
          if (existingRows.length === 0) {
            return { found: false as const, effectiveData: {} as Record<string, any>, removedAssets: [] };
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
            await conn.execute(`UPDATE banners SET ${updates.join(', ')} WHERE id = ?`, params);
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

          return { found: true as const, effectiveData, removedAssets };
        }
      );

      if (!txResult.found) {
        return res.status(404).json({ success: false, error: { code: 'BANNER_NOT_FOUND', message: 'Banner not found' } });
      }

      if (txResult.removedAssets.length > 0) {
        await deleteImagesIfUnreferenced(txResult.removedAssets);
      }

      const updatedRows = await dbQuery<RowDataPacket[]>(`SELECT * FROM banners WHERE id = ? LIMIT 1`, [id]);
      return res.json({ success: true, data: updatedRows[0] || { id, ...txResult.effectiveData } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = resolveCandidateAssets([
      { url: data.image_url, publicId: data.cloudinary_public_id },
    ]).map((a) => a.canonicalKey);

    const mockResult = await withInProcessImageLocks(incomingKeys, async () => {
      const idx = mockRepo.banners.findIndex((b) => String(b.id) === String(id));
      if (idx === -1) {
        return { found: false as const, nextBanner: null as any, removedAssets: [] as any[] };
      }

      const existing = mockRepo.banners[idx];
      const prevImageUrl = existing.image_url ?? existing.image ?? null;
      const prevPublicId = existing.cloudinary_public_id ?? null;

      const effectiveCloudinaryId =
        data.image_url !== undefined || data.cloudinary_public_id !== undefined
          ? reconcilePublicIdMetadata({
              nextUrl: data.image_url,
              incomingPublicId: data.cloudinary_public_id,
              existingUrl: prevImageUrl,
              existingPublicId: prevPublicId,
            })
          : prevPublicId;

      const nextBanner = {
        ...existing,
        ...data,
        cloudinary_public_id: effectiveCloudinaryId,
        ...(data.image_url !== undefined ? { image: data.image_url } : {}),
        ...(data.display_order !== undefined ? { order: data.display_order } : {}),
        ...(data.category_id !== undefined ? { categoryId: data.category_id } : {}),
        updated_at: new Date().toISOString(),
      };
      mockRepo.banners[idx] = nextBanner;

      const nextUrl = data.image_url !== undefined ? data.image_url : prevImageUrl;
      const removedAssets = diffRemovedAssets(
        [{ url: prevImageUrl, publicId: prevPublicId }],
        [{ url: nextUrl, publicId: effectiveCloudinaryId }]
      );

      return { found: true as const, nextBanner, removedAssets };
    });

    if (!mockResult.found) {
      return res.status(404).json({ success: false, error: { code: 'BANNER_NOT_FOUND', message: 'Banner not found' } });
    }

    if (mockResult.removedAssets.length > 0) {
      await deleteImagesIfUnreferenced(mockResult.removedAssets, { dbMode: 'mock' });
    }

    return res.json({ success: true, data: mockResult.nextBanner });
  } catch (error: any) {
    return handleControllerError(res, error, 'BANNER_UPDATE_ERROR', 'CMS:updateBanner');
  }
}

export async function deleteBanner(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const removedRow = await withTransaction(async (conn) => {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, image_url, cloudinary_public_id FROM banners WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (existingRows.length === 0) {
          return null;
        }
        await conn.execute(`DELETE FROM banners WHERE id = ?`, [id]);
        return existingRows[0];
      });

      if (!removedRow) {
        return res.status(404).json({ success: false, error: { code: 'BANNER_NOT_FOUND', message: 'Banner not found' } });
      }

      await deleteImagesIfUnreferenced([
        { url: removedRow.image_url, publicId: removedRow.cloudinary_public_id },
      ]);
      return res.json({ success: true, data: { id, deleted: true } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const existing = mockRepo.banners.find((b) => String(b.id) === String(id));
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'BANNER_NOT_FOUND', message: 'Banner not found' } });
    }
    mockRepo.banners = mockRepo.banners.filter((b) => String(b.id) !== String(id));
    await deleteImagesIfUnreferenced(
      [{ url: existing.image_url ?? existing.image, publicId: existing.cloudinary_public_id }],
      { dbMode: 'mock' }
    );
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'BANNER_DELETE_ERROR', 'CMS:deleteBanner');
  }
}

// =============================================================
// TESTIMONIALS
// =============================================================

export async function getTestimonials(req: Request, res: Response) {
  try {
    if (await isDbLive()) {
      const includeDisabled = isAdminIncludeDisabled(req);
      const rows = await dbQuery<RowDataPacket[]>(
        `SELECT * FROM testimonials ${includeDisabled ? '' : 'WHERE enabled = 1'} ORDER BY display_order ASC`
      );
      return res.json({ success: true, data: rows });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: mockRepo.testimonials });
  } catch (error: any) {
    return handleControllerError(res, error, 'TESTIMONIALS_FETCH_ERROR', 'CMS:getTestimonials');
  }
}

export async function createTestimonial(req: Request, res: Response) {
  try {
    const parsed = testimonialSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;
    const id = `test-${crypto.randomUUID().slice(0, 8)}`;
    const effectivePublicId = reconcilePublicIdMetadata({
      nextUrl: data.avatar_url ?? null,
      incomingPublicId: data.cloudinary_public_id,
    });

    if (await isDbLive()) {
      await withLockedImageMutation(
        [{ url: data.avatar_url, publicId: effectivePublicId }],
        async (conn) => {
          await conn.execute(
            `INSERT INTO testimonials (id, name, location, role, avatar_url, cloudinary_public_id, rating, service, review_en, review_bn, display_order, enabled)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              id,
              data.name,
              data.location || null,
              data.role || null,
              data.avatar_url || null,
              effectivePublicId,
              data.rating,
              data.service || null,
              data.review_en,
              data.review_bn || null,
              data.display_order,
              data.enabled ? 1 : 0,
            ]
          );
        }
      );
      return res.status(201).json({
        success: true,
        data: { id, ...data, cloudinary_public_id: effectivePublicId },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = resolveCandidateAssets([
      { url: data.avatar_url, publicId: effectivePublicId },
    ]).map((a) => a.canonicalKey);
    const newTestimonial = await withInProcessImageLocks(incomingKeys, async () => {
      const created = {
        id,
        ...data,
        cloudinary_public_id: effectivePublicId,
        author: data.name,
        review: data.review_en,
      };
      mockRepo.testimonials.push(created);
      return created;
    });
    return res.status(201).json({ success: true, data: newTestimonial });
  } catch (error: any) {
    return handleControllerError(res, error, 'TESTIMONIAL_CREATE_ERROR', 'CMS:createTestimonial');
  }
}

export async function updateTestimonial(req: Request, res: Response) {
  try {
    const { id } = req.params;
    const parsed = updateTestimonialSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: parsed.error.issues[0]?.message } });
    }
    const data = parsed.data;

    if (await isDbLive()) {
      const txResult = await withLockedImageMutation(
        [{ url: data.avatar_url, publicId: data.cloudinary_public_id }],
        async (conn) => {
          const [existingRows] = await conn.execute<RowDataPacket[]>(
            `SELECT id, avatar_url, cloudinary_public_id FROM testimonials WHERE id = ? LIMIT 1 FOR UPDATE`,
            [id]
          );
          if (existingRows.length === 0) {
            return { found: false as const, effectiveData: {} as Record<string, any>, removedAssets: [] };
          }
          const existing = existingRows[0];

          const effectiveData: Record<string, any> = { ...data };
          if (data.avatar_url !== undefined || data.cloudinary_public_id !== undefined) {
            effectiveData.cloudinary_public_id = reconcilePublicIdMetadata({
              nextUrl: data.avatar_url,
              incomingPublicId: data.cloudinary_public_id,
              existingUrl: existing.avatar_url,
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
            await conn.execute(`UPDATE testimonials SET ${updates.join(', ')} WHERE id = ?`, params);
          }

          const nextUrl = data.avatar_url !== undefined ? data.avatar_url : existing.avatar_url;
          const nextPublicId =
            effectiveData.cloudinary_public_id !== undefined
              ? effectiveData.cloudinary_public_id
              : existing.cloudinary_public_id;
          const removedAssets = diffRemovedAssets(
            [{ url: existing.avatar_url, publicId: existing.cloudinary_public_id }],
            [{ url: nextUrl, publicId: nextPublicId }]
          );

          return { found: true as const, effectiveData, removedAssets };
        }
      );

      if (!txResult.found) {
        return res.status(404).json({ success: false, error: { code: 'TESTIMONIAL_NOT_FOUND', message: 'Testimonial not found' } });
      }

      if (txResult.removedAssets.length > 0) {
        await deleteImagesIfUnreferenced(txResult.removedAssets);
      }

      return res.json({ success: true, data: { id, ...txResult.effectiveData } });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = resolveCandidateAssets([
      { url: data.avatar_url, publicId: data.cloudinary_public_id },
    ]).map((a) => a.canonicalKey);

    const mockResult = await withInProcessImageLocks(incomingKeys, async () => {
      const idx = mockRepo.testimonials.findIndex((t) => String(t.id) === String(id));
      if (idx === -1) {
        return { found: false as const, nextItem: null as any, removedAssets: [] as any[] };
      }
      const existing = mockRepo.testimonials[idx];
      const prevUrl = existing.avatar_url ?? existing.image ?? null;
      const prevPublicId = existing.cloudinary_public_id ?? null;

      const effectiveCloudinaryId =
        data.avatar_url !== undefined || data.cloudinary_public_id !== undefined
          ? reconcilePublicIdMetadata({
              nextUrl: data.avatar_url,
              incomingPublicId: data.cloudinary_public_id,
              existingUrl: prevUrl,
              existingPublicId: prevPublicId,
            })
          : prevPublicId;

      const nextItem = {
        ...existing,
        ...data,
        cloudinary_public_id: effectiveCloudinaryId,
      };
      mockRepo.testimonials[idx] = nextItem;

      const nextUrl = data.avatar_url !== undefined ? data.avatar_url : prevUrl;
      const removedAssets = diffRemovedAssets(
        [{ url: prevUrl, publicId: prevPublicId }],
        [{ url: nextUrl, publicId: effectiveCloudinaryId }]
      );
      return { found: true as const, nextItem, removedAssets };
    });

    if (!mockResult.found) {
      return res.status(404).json({ success: false, error: { code: 'TESTIMONIAL_NOT_FOUND', message: 'Testimonial not found' } });
    }
    if (mockResult.removedAssets.length > 0) {
      await deleteImagesIfUnreferenced(mockResult.removedAssets, { dbMode: 'mock' });
    }
    return res.json({ success: true, data: mockResult.nextItem });
  } catch (error: any) {
    return handleControllerError(res, error, 'TESTIMONIAL_UPDATE_ERROR', 'CMS:updateTestimonial');
  }
}

export async function deleteTestimonial(req: Request, res: Response) {
  try {
    const { id } = req.params;
    if (await isDbLive()) {
      const removedRow = await withTransaction(async (conn) => {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          `SELECT id, avatar_url, cloudinary_public_id FROM testimonials WHERE id = ? LIMIT 1 FOR UPDATE`,
          [id]
        );
        if (existingRows.length === 0) {
          return null;
        }
        await conn.execute(`DELETE FROM testimonials WHERE id = ?`, [id]);
        return existingRows[0];
      });

      if (!removedRow) {
        return res.status(404).json({ success: false, error: { code: 'TESTIMONIAL_NOT_FOUND', message: 'Testimonial not found' } });
      }

      await deleteImagesIfUnreferenced([
        { url: removedRow.avatar_url, publicId: removedRow.cloudinary_public_id },
      ]);
      return res.json({ success: true, data: { id, deleted: true } });
    }
    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const existing = mockRepo.testimonials.find((t) => String(t.id) === String(id));
    if (!existing) {
      return res.status(404).json({ success: false, error: { code: 'TESTIMONIAL_NOT_FOUND', message: 'Testimonial not found' } });
    }
    mockRepo.testimonials = mockRepo.testimonials.filter((t) => String(t.id) !== String(id));
    await deleteImagesIfUnreferenced(
      [{ url: existing.avatar_url ?? existing.image, publicId: existing.cloudinary_public_id }],
      { dbMode: 'mock' }
    );
    return res.json({ success: true, data: { id, deleted: true } });
  } catch (error: any) {
    return handleControllerError(res, error, 'TESTIMONIAL_DELETE_ERROR', 'CMS:deleteTestimonial');
  }
}

// =============================================================
// SITE SETTINGS, LOGO, WHATSAPP & REPAIR SERVICES (Phase 5)
// =============================================================

const PUBLIC_SETTING_KEYS = new Set<string>(ALLOWED_SETTING_KEYS);

function stripSensitiveKeysDeep(value: any): any {
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveKeysDeep(item));
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_SETTING_KEY_PATTERN.test(k)) {
      continue;
    }
    out[k] = stripSensitiveKeysDeep(v);
  }
  return out;
}

function pickAllowedFields(source: any, allowedKeys: string[]): Record<string, any> {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return {};
  }
  const out: Record<string, any> = {};
  for (const key of allowedKeys) {
    if (source[key] !== undefined && !SENSITIVE_SETTING_KEY_PATTERN.test(key)) {
      out[key] = stripSensitiveKeysDeep(source[key]);
    }
  }
  return out;
}

export function sanitizePublicSetting(key: string, raw: any): Record<string, any> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  if (key === 'global') {
    const safeGlobal = pickAllowedFields(raw, [
      'id',
      'siteName',
      'siteName_bn',
      'subtitle',
      'subtitle_bn',
      'address',
      'address_bn',
      'topBarAddress',
      'topBarAddress_bn',
      'free_delivery_min_amount',
      'bkashNumber',
      'nagadNumber',
      'navigation',
      'flashDealsConfig',
      'testimonialsConfig',
      'whatsappBanner',
      'whyChooseUs',
      'aboutPage',
      'aboutUsContent',
      'contactPage',
      'filterFeatures',
      'footer',
      'openingNotice',
      'repairServices',
      'repair_services',
    ]);

    if (raw.topBar && typeof raw.topBar === 'object') {
      safeGlobal.topBar = pickAllowedFields(raw.topBar, [
        'freeShippingLimit',
        'phone',
        'whatsapp',
        'bkashNumber',
        'nagadNumber',
        'trackOrderUrl',
      ]);
    }

    if (raw.paymentSettings && typeof raw.paymentSettings === 'object') {
      safeGlobal.paymentSettings = pickAllowedFields(raw.paymentSettings, [
        'codEnabled',
        'bkashEnabled',
        'nagadEnabled',
        'bkashNumber',
        'nagadNumber',
        'bkashType',
        'bkashAccountType',
        'nagadType',
        'nagadAccountType',
        'codMaxAmount',
        'defaultDeliveryFee',
        'freeShippingLimit',
        'updatedAt',
      ]);
    }

    return safeGlobal;
  }

  if (key === 'logo_settings') {
    return pickAllowedFields(raw, [
      'id',
      'logo_url',
      'mobile_logo_url',
      'favicon_url',
      'site_name',
      'logo_status',
      'office_address',
      'phone_number',
      'support_email',
      'bkash_number',
      'nagad_number',
      'address',
      'phone',
      'email',
      'updated_at',
      'logoVersion',
    ]);
  }

  if (key === 'whatsapp_settings') {
    return pickAllowedFields(raw, [
      'id',
      'whatsapp_number',
      'phone_number',
      'default_message',
      'tooltip_text',
      'button_status',
      'enabled',
      'button_position',
      'updated_at',
    ]);
  }

  return stripSensitiveKeysDeep(raw);
}

export async function fetchSettingByKey(res: Response, key: string) {
  try {
    if (!PUBLIC_SETTING_KEYS.has(key)) {
      return res.status(403).json({
        success: false,
        error: { code: 'FORBIDDEN', message: `Setting "${key}" is not publicly accessible.` },
      });
    }

    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(`SELECT config_json FROM site_settings WHERE setting_key = ? LIMIT 1`, [key]);
      const row = rows[0];
      if (row && row.config_json) {
        const val = typeof row.config_json === 'string' ? JSON.parse(row.config_json) : row.config_json;
        return res.json({ success: true, data: sanitizePublicSetting(key, val) });
      }
      const fallback = isMockDataEnabled() ? mockRepo.siteSettings[key] || {} : {};
      return res.json({ success: true, data: sanitizePublicSetting(key, fallback) });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: sanitizePublicSetting(key, mockRepo.siteSettings[key] || {}) });
  } catch (error: any) {
    return handleControllerError(res, error, 'SETTING_FETCH_ERROR', 'CMS:fetchSettingByKey');
  }
}

export async function getSettingByKey(req: Request, res: Response) {
  const key = req.params.key || 'global';
  return fetchSettingByKey(res, key);
}

export async function getAdminSettingByKey(req: Request, res: Response) {
  try {
    const key = (req.params.key || 'global').trim();
    if (!isAllowedSettingKey(key)) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'INVALID_SETTING_KEY',
          message: `Unknown setting key "${key}". Allowed keys: ${ALLOWED_SETTING_KEYS.join(', ')}`,
        },
      });
    }

    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(`SELECT config_json FROM site_settings WHERE setting_key = ? LIMIT 1`, [key]);
      const row = rows[0];
      if (row && row.config_json) {
        const val = typeof row.config_json === 'string' ? JSON.parse(row.config_json) : row.config_json;
        return res.json({ success: true, data: val });
      }
      return res.json({ success: true, data: isMockDataEnabled() ? mockRepo.siteSettings[key] || {} : {} });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: mockRepo.siteSettings[key] || {} });
  } catch (error: any) {
    return handleControllerError(res, error, 'SETTING_FETCH_ERROR', 'CMS:getAdminSettingByKey');
  }
}

export async function getAllAdminSettings(_req: Request, res: Response) {
  try {
    if (await isDbLive()) {
      const rows = await dbQuery<RowDataPacket[]>(`SELECT setting_key, config_json, updated_at FROM site_settings ORDER BY setting_key ASC`);
      const settings: Record<string, any> = {};
      for (const row of rows) {
        const key = String(row.setting_key);
        if (!isAllowedSettingKey(key)) continue;
        const val = typeof row.config_json === 'string' ? JSON.parse(row.config_json) : row.config_json;
        settings[key] = val;
      }
      return res.json({ success: true, data: settings });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    return res.json({ success: true, data: mockRepo.siteSettings });
  } catch (error: any) {
    return handleControllerError(res, error, 'SETTING_FETCH_ERROR', 'CMS:getAllAdminSettings');
  }
}

export async function updateSettingByKey(req: Request, res: Response) {
  try {
    const key = (req.params.key || 'global').trim();
    if (
      req.body &&
      typeof req.body === 'object' &&
      !Array.isArray(req.body) &&
      typeof req.body.setting_key === 'string' &&
      req.body.setting_key.trim() !== key
    ) {
      return res.status(400).json({
        success: false,
        error: {
          code: 'SETTING_KEY_MISMATCH',
          message: `Body setting_key "${req.body.setting_key}" does not match route key "${key}".`,
        },
      });
    }

    const rawConfig =
      req.body &&
      typeof req.body === 'object' &&
      !Array.isArray(req.body) &&
      typeof req.body.setting_key === 'string' &&
      req.body.config !== undefined
        ? req.body.config
        : req.body;

    const validation = validateSettingConfigForKey(key, rawConfig);
    if (!validation.success || 'code' in validation) {
      const errValidation = validation as {
        code: string;
        message: string;
        details?: unknown;
      };
      return res.status(400).json({
        success: false,
        error: {
          code: errValidation.code,
          message: errValidation.message,
          ...(errValidation.details ? { details: errValidation.details } : {}),
        },
      });
    }

    const { settingKey, config } = validation;
    const updaterId = req.user?.userId || null;
    const incomingAssets = collectManagedAssetsFromSettingConfig(settingKey, config);

    if (await isDbLive()) {
      const removedAssets = await withLockedImageMutation(incomingAssets, async (conn) => {
        const [existingRows] = await conn.execute<RowDataPacket[]>(
          `SELECT config_json FROM site_settings WHERE setting_key = ? LIMIT 1 FOR UPDATE`,
          [settingKey]
        );
        const previousAssets =
          existingRows.length > 0
            ? collectManagedAssetsFromSettingConfig(settingKey, existingRows[0].config_json)
            : [];

        await conn.execute(
          `INSERT INTO site_settings (setting_key, config_json, updated_by)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE config_json = VALUES(config_json), updated_by = VALUES(updated_by)`,
          [settingKey, JSON.stringify(config), updaterId]
        );

        return diffRemovedAssets(previousAssets, incomingAssets);
      });

      if (removedAssets.length > 0) {
        await deleteImagesIfUnreferenced(removedAssets);
      }

      return res.json({ success: true, data: config });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);
    const incomingKeys = incomingAssets.map((a) => a.canonicalKey);
    const removedAssets = await withInProcessImageLocks(incomingKeys, async () => {
      const previousAssets = collectManagedAssetsFromSettingConfig(
        settingKey,
        mockRepo.siteSettings[settingKey]
      );
      mockRepo.siteSettings[settingKey] = config;
      return diffRemovedAssets(previousAssets, incomingAssets);
    });

    if (removedAssets.length > 0) {
      await deleteImagesIfUnreferenced(removedAssets, { dbMode: 'mock' });
    }
    return res.json({ success: true, data: mockRepo.siteSettings[settingKey] });
  } catch (error: any) {
    return handleControllerError(res, error, 'SETTING_UPDATE_ERROR', 'CMS:updateSettingByKey');
  }
}

// =============================================================
// SUPER ADMIN DATABASE BACKUP EXPORT
// =============================================================

export async function exportBackup(req: Request, res: Response) {
  try {
    if (await isDbLive()) {
      const [
        categories,
        subcategories,
        brands,
        measurementUnits,
        products,
        productImages,
        inventory,
        deliveryAreas,
        coupons,
        banners,
        testimonials,
        siteSettings,
        orders,
        orderItems,
        payments,
        users,
      ] = await Promise.all([
        dbQuery<RowDataPacket[]>(`SELECT * FROM categories ORDER BY display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM subcategories ORDER BY display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM brands ORDER BY display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM measurement_units ORDER BY display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM products ORDER BY created_at DESC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM product_images ORDER BY product_id ASC, display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM inventory`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM delivery_areas ORDER BY shipping_charge ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM coupons ORDER BY created_at DESC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM banners ORDER BY display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM testimonials ORDER BY display_order ASC`),
        dbQuery<RowDataPacket[]>(`SELECT setting_key, config_json, updated_by, created_at, updated_at FROM site_settings`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM orders ORDER BY created_at DESC`),
        dbQuery<RowDataPacket[]>(`SELECT * FROM order_items`),
        dbQuery<RowDataPacket[]>(
          `SELECT id, order_id, method, status, amount, refunded_amount, currency, provider, gateway_connected,
                  sender_number, bank_name, sender_account, trx_id, transaction_id, idempotency_key,
                  verified_by, verified_at, rejection_reason, failure_reason, raw_response, notes,
                  proof_filename, proof_mime, proof_size, proof_uploaded_at, created_at, updated_at
           FROM payments`
        ),
        dbQuery<RowDataPacket[]>(
          `SELECT id, name, email, phone, avatar_url, provider, status, email_verified, last_login_at, total_orders, total_spent, created_at, updated_at
           FROM users ORDER BY created_at DESC`
        ),
      ]);

      return res.json({
        success: true,
        data: {
          exportedAt: new Date().toISOString(),
          exportedBy: req.user?.userId || null,
          source: 'mysql',
          tables: {
            categories,
            subcategories,
            brands,
            measurement_units: measurementUnits,
            products,
            product_images: productImages,
            inventory,
            delivery_areas: deliveryAreas,
            coupons,
            banners,
            testimonials,
            site_settings: siteSettings,
            orders,
            order_items: orderItems,
            payments,
            users,
          },
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    return res.json({
      success: true,
      data: {
        exportedAt: new Date().toISOString(),
        exportedBy: req.user?.userId || null,
        source: 'mock_dev',
        tables: {
          categories: mockRepo.categories,
          subcategories: mockRepo.subcategories,
          brands: mockRepo.brands,
          measurement_units: mockRepo.measurementUnits,
          products: mockRepo.products,
          product_images: [],
          inventory: mockRepo.inventory,
          delivery_areas: mockRepo.deliveryAreas,
          coupons: mockRepo.coupons,
          banners: mockRepo.banners,
          testimonials: mockRepo.testimonials,
          site_settings: mockRepo.siteSettings,
          orders: mockRepo.orders,
          order_items: mockRepo.orderItems,
          payments: [],
          users: [],
        },
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'BACKUP_EXPORT_ERROR', 'CMS:exportBackup');
  }
}
