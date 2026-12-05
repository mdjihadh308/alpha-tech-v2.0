import { Router } from 'express';
import { requireAuth, requireStaff, requireAdmin, requireSuperAdmin, optionalAuth } from '../middleware/auth.ts';

import {
  getProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
  getSubcategories,
  createSubcategory,
  updateSubcategory,
  deleteSubcategory,
  updateSubcategoryBrands,
  getBrands,
  createBrand,
  updateBrand,
  deleteBrand,
  getInventory,
  updateInventory,
  getUnits,
  createUnit,
  updateUnit,
  deleteUnit,
} from '../controllers/catalogController.ts';

import {
  createOrder,
  getOrders,
  getOrderById,
  updateOrderStatus,
  verifyPayment,
  validateCoupon,
  calculateShippingFee,
} from '../controllers/checkoutController.ts';

import {
  getPublicPaymentMethods,
  createPayment,
  getMyPayments,
  getPaymentDetails,
  uploadProofMiddleware,
  uploadPaymentProof,
  downloadPaymentProof,
  receivePaymentWebhook,
  listAdminPayments,
  getAdminPaymentMethods,
  updateAdminPaymentMethod,
  reviewPayment,
  verifyPaymentEndpoint,
  refundPaymentEndpoint,
  updatePaymentStatusEndpoint,
  listPaymentAuditLogs,
} from '../controllers/paymentController.ts';

import {
  getAddresses,
  createAddress,
  deleteAddress,
  getProductReviews,
  createReview,
  getCart,
  syncCart,
  getWishlist,
  toggleWishlist,
  getUsers,
  getUserById,
  updateUserStatus,
} from '../controllers/customerController.ts';

import {
  getDeliveryAreas,
  getDeliveryAreaById,
  createDeliveryArea,
  updateDeliveryArea,
  deleteDeliveryArea,
  getCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  getBanners,
  createBanner,
  updateBanner,
  deleteBanner,
  getTestimonials,
  createTestimonial,
  updateTestimonial,
  deleteTestimonial,
  getSettingByKey,
  getAdminSettingByKey,
  getAllAdminSettings,
  updateSettingByKey,
  exportBackup,
} from '../controllers/cmsController.ts';

import { getDashboardStats } from '../controllers/dashboardController.ts';
import {
  listStaff,
  getStaffById,
  createStaff,
  updateStaff,
  updateStaffStatus,
  updateStaffRole,
  getStaffAuditLogs,
} from '../controllers/staffController.ts';
import {
  uploadSingleImageMiddleware,
  uploadImage,
  getStorageOrphanScanReport,
} from '../controllers/uploadController.ts';
import { createRateLimiter } from '../middleware/rateLimiter.ts';

const router = Router();
const uploadRateLimiter = createRateLimiter(15 * 60 * 1000, 20);
const staffRateLimiter = createRateLimiter(15 * 60 * 1000, 60);

// =============================================================
// 1. PRODUCTS & CATALOG
// =============================================================
router.get('/products', optionalAuth, getProducts);
router.get('/products/:id', optionalAuth, getProductById);
router.post('/products', requireAuth, requireStaff, createProduct);
router.put('/products/:id', requireAuth, requireStaff, updateProduct);
router.delete('/products/:id', requireAuth, requireStaff, deleteProduct);

// Categories
router.get('/categories', optionalAuth, getCategories);
router.post('/categories', requireAuth, requireAdmin, createCategory);
router.put('/categories/:id', requireAuth, requireAdmin, updateCategory);
router.delete('/categories/:id', requireAuth, requireAdmin, deleteCategory);

// Subcategories
router.get('/subcategories', optionalAuth, getSubcategories);
router.post('/subcategories', requireAuth, requireAdmin, createSubcategory);
router.put('/subcategories/:id', requireAuth, requireAdmin, updateSubcategory);
router.put('/subcategories/:id/brands', requireAuth, requireAdmin, updateSubcategoryBrands);
router.delete('/subcategories/:id', requireAuth, requireAdmin, deleteSubcategory);

// Brands
router.get('/brands', optionalAuth, getBrands);
router.post('/brands', requireAuth, requireAdmin, createBrand);
router.put('/brands/:id', requireAuth, requireAdmin, updateBrand);
router.delete('/brands/:id', requireAuth, requireAdmin, deleteBrand);

// Inventory
router.get('/inventory', requireAuth, requireStaff, getInventory);
router.patch('/inventory/:productId', requireAuth, requireStaff, updateInventory);

// Measurement Units
router.get('/units', optionalAuth, getUnits);
router.post('/units', requireAuth, requireAdmin, createUnit);
router.put('/units/:id', requireAuth, requireAdmin, updateUnit);
router.delete('/units/:id', requireAuth, requireAdmin, deleteUnit);
router.get('/measurement-units', optionalAuth, getUnits);
router.post('/measurement-units', requireAuth, requireAdmin, createUnit);
router.put('/measurement-units/:id', requireAuth, requireAdmin, updateUnit);
router.delete('/measurement-units/:id', requireAuth, requireAdmin, deleteUnit);

const orderRateLimiter = createRateLimiter(15 * 60 * 1000, 30);
const couponRateLimiter = createRateLimiter(15 * 60 * 1000, 60);
const webhookRateLimiter = createRateLimiter(15 * 60 * 1000, 120);

// =============================================================
// 2. CHECKOUT, ORDERS & PAYMENT MANAGEMENT SYSTEM
// =============================================================
router.post('/orders', orderRateLimiter, optionalAuth, createOrder);
router.post('/checkout', orderRateLimiter, optionalAuth, createOrder);
router.get('/orders', requireAuth, getOrders);
router.get('/orders/:id', requireAuth, getOrderById);
router.patch('/orders/:id/status', requireAuth, requireStaff, updateOrderStatus);
router.post('/coupons/validate', couponRateLimiter, validateCoupon);
router.post('/shipping/calculate', optionalAuth, calculateShippingFee);

// Public & Webhook Payment Endpoints
router.get('/payment-methods', getPublicPaymentMethods);
router.post('/payments/webhooks/:provider', webhookRateLimiter, receivePaymentWebhook);

// Customer & Scoped Payment Endpoints (order of literal paths before :id matters)
router.get('/payments/my', requireAuth, getMyPayments);
router.post('/payments', requireAuth, createPayment);
router.post('/payments/verify', requireAuth, requireAdmin, verifyPayment);
router.post('/payments/:id/verify', requireAuth, requireAdmin, verifyPaymentEndpoint);
router.post('/payments/:id/proof', uploadRateLimiter, optionalAuth, uploadProofMiddleware, uploadPaymentProof);
router.get('/payments/:id/proof', requireAuth, downloadPaymentProof);
router.get('/payments/:id', requireAuth, getPaymentDetails);

// Admin Payment Management Endpoints
router.get('/admin/payment-methods', requireAuth, requireAdmin, getAdminPaymentMethods);
router.put('/admin/payment-methods/:code', requireAuth, requireAdmin, updateAdminPaymentMethod);
router.get('/admin/payments/audit-logs', requireAuth, requireAdmin, listPaymentAuditLogs);
router.get('/admin/payments', requireAuth, requireAdmin, listAdminPayments);
router.get('/admin/payments/:id', requireAuth, requireAdmin, getPaymentDetails);
router.post('/admin/payments/:id/review', requireAuth, requireAdmin, reviewPayment);
router.post('/admin/payments/:id/refund', requireAuth, requireAdmin, refundPaymentEndpoint);
router.patch('/admin/payments/:id/status', requireAuth, requireAdmin, updatePaymentStatusEndpoint);

// =============================================================
// 3. CUSTOMER ENGAGEMENT (Addresses, Reviews, Cart, Wishlist, Directory)
// =============================================================
router.get('/addresses', requireAuth, getAddresses);
router.post('/addresses', requireAuth, createAddress);
router.delete('/addresses/:id', requireAuth, deleteAddress);

router.get('/reviews/:productId', getProductReviews);
router.post('/reviews', requireAuth, createReview);

router.get('/cart', requireAuth, getCart);
router.post('/cart/sync', requireAuth, syncCart);

router.get('/wishlist', requireAuth, getWishlist);
router.post('/wishlist/:productId/toggle', requireAuth, toggleWishlist);

router.get('/users', requireAuth, requireAdmin, getUsers);
router.get('/users/:id', requireAuth, requireAdmin, getUserById);
router.patch('/users/:id/status', requireAuth, requireAdmin, updateUserStatus);

// =============================================================
// 4. CMS (Banners, Testimonials, Delivery Areas, Coupons, Settings)
// =============================================================
router.get('/delivery-areas', optionalAuth, getDeliveryAreas);
router.get('/delivery-areas/:id', optionalAuth, getDeliveryAreaById);
router.post('/delivery-areas', requireAuth, requireAdmin, createDeliveryArea);
router.put('/delivery-areas/:id', requireAuth, requireAdmin, updateDeliveryArea);
router.patch('/delivery-areas/:id', requireAuth, requireAdmin, updateDeliveryArea);
router.delete('/delivery-areas/:id', requireAuth, requireAdmin, deleteDeliveryArea);

router.get('/coupons', requireAuth, requireAdmin, getCoupons);
router.post('/coupons', requireAuth, requireAdmin, createCoupon);
router.put('/coupons/:id', requireAuth, requireAdmin, updateCoupon);
router.delete('/coupons/:id', requireAuth, requireAdmin, deleteCoupon);

router.get('/banners', optionalAuth, getBanners);
router.post('/banners', requireAuth, requireAdmin, createBanner);
router.put('/banners/:id', requireAuth, requireAdmin, updateBanner);
router.delete('/banners/:id', requireAuth, requireAdmin, deleteBanner);

router.get('/testimonials', optionalAuth, getTestimonials);
router.post('/testimonials', requireAuth, requireAdmin, createTestimonial);
router.put('/testimonials/:id', requireAuth, requireAdmin, updateTestimonial);
router.delete('/testimonials/:id', requireAuth, requireAdmin, deleteTestimonial);

router.get('/settings/:key', getSettingByKey);
router.put('/settings/:key', requireAuth, requireAdmin, updateSettingByKey);
router.get('/settings', (req, res) => getSettingByKey(req, res));
router.put('/settings', requireAuth, requireAdmin, (req, res) => updateSettingByKey(req, res));

router.get('/admin/settings', requireAuth, requireAdmin, getAllAdminSettings);
router.get('/admin/settings/:key', requireAuth, requireAdmin, getAdminSettingByKey);
router.get('/admin/backup', requireAuth, requireSuperAdmin, exportBackup);

// =============================================================
// 4B. STAFF MANAGEMENT & RBAC (Admin & Super Admin)
// =============================================================
router.get('/admin/staff/audit-logs', staffRateLimiter, requireAuth, requireSuperAdmin, getStaffAuditLogs);
router.get('/admin/staff', staffRateLimiter, requireAuth, requireAdmin, listStaff);
router.post('/admin/staff', staffRateLimiter, requireAuth, requireAdmin, createStaff);
router.get('/admin/staff/:id', staffRateLimiter, requireAuth, requireAdmin, getStaffById);
router.patch('/admin/staff/:id', staffRateLimiter, requireAuth, requireAdmin, updateStaff);
router.patch('/admin/staff/:id/status', staffRateLimiter, requireAuth, requireAdmin, updateStaffStatus);
router.patch('/admin/staff/:id/role', staffRateLimiter, requireAuth, requireAdmin, updateStaffRole);

// =============================================================
// 5. ADMIN DASHBOARD & UPLOADS
// =============================================================
router.get('/dashboard/stats', requireAuth, requireStaff, getDashboardStats);
router.post('/uploads', requireAuth, uploadRateLimiter, uploadSingleImageMiddleware, uploadImage);
router.get('/admin/storage/orphan-scan', requireAuth, requireAdmin, getStorageOrphanScanReport);

const ALLOWED_COLLECTIONS = new Set([
  'products',
  'categories',
  'subcategories',
  'brands',
  'orders',
  'users',
  'deliveryAreas',
  'delivery_areas',
  'coupons',
  'banners',
  'heroSlides',
  'testimonials',
  'measurement_units',
  'units',
]);

const MANAGER_ALLOWED_COLLECTIONS = new Set([
  'products',
  'categories',
  'subcategories',
  'brands',
  'orders',
  'measurement_units',
  'units',
]);

// Compatibility Collections mapping for generic collection callers
router.get('/collections/:collection', requireAuth, requireStaff, (req, res) => {
  const col = req.params.collection;
  if (!ALLOWED_COLLECTIONS.has(col)) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_COLLECTION', message: `Collection "${col}" is not allowlisted.` },
    });
  }
  const isAdminOrAbove = Boolean(req.user?.roles?.some((r) => r === 'admin' || r === 'super_admin'));
  if (!isAdminOrAbove && !MANAGER_ALLOWED_COLLECTIONS.has(col)) {
    return res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'Managers do not have permission to access this collection.' },
    });
  }
  if (col === 'products') return getProducts(req, res);
  if (col === 'categories') return getCategories(req, res);
  if (col === 'subcategories') return getSubcategories(req, res);
  if (col === 'brands') return getBrands(req, res);
  if (col === 'orders') return getOrders(req, res);
  if (col === 'users') return getUsers(req, res);
  if (col === 'deliveryAreas' || col === 'delivery_areas') return getDeliveryAreas(req, res);
  if (col === 'coupons') return getCoupons(req, res);
  if (col === 'banners' || col === 'heroSlides') return getBanners(req, res);
  if (col === 'testimonials') return getTestimonials(req, res);
  if (col === 'measurement_units' || col === 'units') return getUnits(req, res);
  return res.json({ success: true, data: [] });
});

export default router;
