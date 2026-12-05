import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  me,
  updateProfile,
  uploadProfileAvatar,
  removeProfileAvatar,
  changePassword,
  forgotPassword,
  resetPassword,
} from '../controllers/authController.ts';
import { uploadAvatarImageMiddleware } from '../controllers/uploadController.ts';
import { requireAuth, requireAdmin, requireSuperAdmin, requireCsrfProtection } from '../middleware/auth.ts';
import { createRateLimiter } from '../middleware/rateLimiter.ts';

const router = Router();

const authRateLimiter = createRateLimiter(15 * 60 * 1000, 20); // 20 requests per 15 min per IP
const refreshRateLimiter = createRateLimiter(15 * 60 * 1000, 60); // 60 requests per 15 min per IP
const avatarUploadRateLimiter = createRateLimiter(15 * 60 * 1000, 20); // 20 avatar uploads per 15 min per IP

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/refresh', refreshRateLimiter, requireCsrfProtection, refresh);
router.post('/logout', requireCsrfProtection, logout);
router.get('/me', requireAuth, me);
router.put('/profile', requireAuth, updateProfile);
router.post('/profile/avatar', requireAuth, avatarUploadRateLimiter, uploadAvatarImageMiddleware, uploadProfileAvatar);
router.delete('/profile/avatar', requireAuth, removeProfileAvatar);
router.post('/change-password', requireAuth, changePassword);
router.post('/forgot-password', authRateLimiter, forgotPassword);
router.post('/reset-password', authRateLimiter, resetPassword);

// Example protected admin route verifying RBAC middleware
router.get('/admin-ping', requireAuth, requireAdmin, (req, res) => {
  res.json({ success: true, message: 'Welcome to admin protected area', user: req.user });
});

// Example protected super-admin route verifying RBAC middleware
router.get('/super-admin-ping', requireAuth, requireSuperAdmin, (req, res) => {
  res.json({ success: true, message: 'Welcome to super-admin protected area', user: req.user });
});

export default router;
