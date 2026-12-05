import type { Request } from 'express';

const STAFF_ROLES = new Set(['manager', 'admin', 'super_admin']);

export function isStaffRequest(req: Request): boolean {
  const roles = req.user?.roles;
  if (!Array.isArray(roles) || roles.length === 0) return false;
  return roles.some((role) => STAFF_ROLES.has(String(role)));
}

function computeAvailableQty(row: Record<string, any>): number | null {
  if (row.available_qty !== undefined && row.available_qty !== null && row.available_qty !== '') {
    return Math.max(0, Number(row.available_qty) || 0);
  }
  if (row.stock_qty !== undefined && row.stock_qty !== null && row.stock_qty !== '') {
    const stock = Number(row.stock_qty) || 0;
    const reserved = Number(row.reserved_qty ?? 0) || 0;
    return Math.max(0, stock - reserved);
  }
  if (row.stock !== undefined && row.stock !== null && row.stock !== '') {
    const stock = Number(row.stock) || 0;
    const reserved = Number(row.reserved_qty ?? 0) || 0;
    return Math.max(0, stock - reserved);
  }
  return null;
}

function stripInventoryFields(row: Record<string, any>): Record<string, any> {
  const {
    stock: _stock,
    stock_qty: _stockQty,
    reserved_qty: _reservedQty,
    available_qty: _availableQty,
    low_stock_threshold: _lowStockThreshold,
    is_low_stock: _isLowStock,
    min_stock: _minStock,
    reorder_level: _reorderLevel,
    ...rest
  } = row;
  return rest;
}

export function serializePublicProduct<T extends Record<string, any>>(row: T): Record<string, any> {
  const availableQty = computeAvailableQty(row);
  const explicitOutOfStock = row.status === 'Out of Stock';

  let inStock: boolean;
  if (explicitOutOfStock) {
    inStock = false;
  } else if (availableQty !== null) {
    inStock = availableQty > 0;
  } else if (typeof row.in_stock === 'boolean') {
    inStock = row.in_stock;
  } else if (typeof row.inStock === 'boolean') {
    inStock = row.inStock;
  } else {
    inStock = true;
  }

  const normalizedStatus =
    row.status === 'Active' && !inStock
      ? 'Out of Stock'
      : row.status || (inStock ? 'Active' : 'Out of Stock');

  const safeRest = stripInventoryFields(row);
  return {
    ...safeRest,
    status: normalizedStatus,
    in_stock: inStock,
  };
}

export function serializeAdminProduct<T extends Record<string, any>>(row: T): Record<string, any> {
  const stockQty = Math.max(0, Number(row.stock_qty ?? row.stock ?? 0) || 0);
  const reservedQty = Math.max(0, Number(row.reserved_qty ?? 0) || 0);
  const availableQty =
    row.available_qty !== undefined && row.available_qty !== null
      ? Math.max(0, Number(row.available_qty) || 0)
      : Math.max(0, stockQty - reservedQty);
  const lowStockThreshold = Math.max(0, Number(row.low_stock_threshold ?? 5) || 0);
  const inStock = row.status !== 'Out of Stock' && availableQty > 0;

  return {
    ...row,
    stock: stockQty,
    stock_qty: stockQty,
    reserved_qty: reservedQty,
    available_qty: availableQty,
    low_stock_threshold: lowStockThreshold,
    in_stock: inStock,
    is_low_stock: availableQty <= lowStockThreshold,
  };
}

export function serializeProductForCaller(req: Request, row: Record<string, any>): Record<string, any> {
  return isStaffRequest(req) ? serializeAdminProduct(row) : serializePublicProduct(row);
}

export function serializePublicCartItem(row: Record<string, any>): Record<string, any> {
  return serializePublicProduct(row);
}
