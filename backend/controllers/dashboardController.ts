import { Request, Response } from 'express';
import { RowDataPacket } from 'mysql2/promise';
import { dbQuery } from '../config/db.ts';
import { isMockDataEnabled } from '../config/env.ts';
import { mockRepo } from '../services/mockRepository.ts';
import { isDbLive, sendDbUnavailable, handleControllerError } from '../utils/controllerError.ts';

export async function getDashboardStats(req: Request, res: Response) {
  try {
    const isAdminOrAbove = Boolean(req.user?.roles?.some((r) => r === 'admin' || r === 'super_admin'));

    if (await isDbLive()) {
      const salesRows = await dbQuery<RowDataPacket[]>(
        isAdminOrAbove
          ? `SELECT COALESCE(SUM(total), 0) AS total_sales, COUNT(id) AS total_orders
             FROM orders WHERE status != 'Cancelled'`
          : `SELECT COUNT(id) AS total_orders
             FROM orders WHERE status != 'Cancelled'`
      );
      const salesRow = salesRows[0];

      const prodRows = await dbQuery<RowDataPacket[]>(`SELECT COUNT(id) AS total_products FROM products WHERE enabled = 1`);
      const prodRow = prodRows[0];

      let totalCustomers: number | null = null;
      if (isAdminOrAbove) {
        const custRows = await dbQuery<RowDataPacket[]>(`SELECT COUNT(id) AS total_customers FROM users`);
        totalCustomers = Number(custRows[0]?.total_customers || 0);
      }

      const lowStockRows = await dbQuery<RowDataPacket[]>(
        `SELECT p.id, p.name, p.sku, p.price, p.primary_image_url,
                i.stock_qty, COALESCE(i.reserved_qty, 0) AS reserved_qty,
                GREATEST(0, COALESCE(i.stock_qty, 0) - COALESCE(i.reserved_qty, 0)) AS available_qty,
                i.low_stock_threshold
         FROM inventory i
         JOIN products p ON i.product_id = p.id
         WHERE GREATEST(0, COALESCE(i.stock_qty, 0) - COALESCE(i.reserved_qty, 0)) <= i.low_stock_threshold
         ORDER BY available_qty ASC, i.stock_qty ASC LIMIT 5`
      );

      let trendRows: RowDataPacket[] = [];
      if (isAdminOrAbove) {
        trendRows = await dbQuery<RowDataPacket[]>(
          `SELECT DATE(created_at) AS order_date, SUM(total) AS daily_sales
           FROM orders
           WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY) AND status != 'Cancelled'
           GROUP BY DATE(created_at)
           ORDER BY order_date ASC`
        );
      }

      return res.json({
        success: true,
        data: {
          sales: isAdminOrAbove ? Number(salesRow?.total_sales || 0) : null,
          orders: Number(salesRow?.total_orders || 0),
          products: Number(prodRow?.total_products || 0),
          customers: totalCustomers,
          lowStockProducts: lowStockRows,
          salesTrend: isAdminOrAbove ? trendRows : [],
        },
      });
    }

    if (!isMockDataEnabled()) return sendDbUnavailable(res);

    // Offline / Mock fallback
    const totalSales = mockRepo.orders
      .filter((o) => o.status !== 'Cancelled')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const totalOrders = mockRepo.orders.length;
    const totalProducts = mockRepo.products.length;
    const totalCustomers = 2;

    const lowStock = Object.entries(mockRepo.inventory)
      .filter(([_, v]) => Math.max(0, v.stock_qty - Number((v as any).reserved_qty || 0)) <= v.low_stock_threshold)
      .slice(0, 5)
      .map(([id, v]) => {
        const prod = mockRepo.products.find((p) => p.id === id) || {};
        const reserved = Number((v as any).reserved_qty || 0);
        return {
          id,
          name: prod.name || id,
          sku: prod.sku || '',
          price: prod.price || 0,
          primary_image_url: prod.primary_image_url || prod.image || '',
          stock_qty: v.stock_qty,
          reserved_qty: reserved,
          available_qty: Math.max(0, v.stock_qty - reserved),
          low_stock_threshold: v.low_stock_threshold,
        };
      });

    return res.json({
      success: true,
      data: {
        sales: isAdminOrAbove ? totalSales : null,
        orders: totalOrders,
        products: totalProducts,
        customers: isAdminOrAbove ? totalCustomers : null,
        lowStockProducts: lowStock,
        salesTrend: isAdminOrAbove
          ? [
              { name: 'Sat', sales: 15000 },
              { name: 'Sun', sales: 32000 },
              { name: 'Mon', sales: 48000 },
              { name: 'Tue', sales: 29000 },
              { name: 'Wed', sales: 65000 },
              { name: 'Thu', sales: 54000 },
              { name: 'Fri', sales: totalSales },
            ]
          : [],
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'DASHBOARD_ERROR', 'Dashboard:getDashboardStats');
  }
}
