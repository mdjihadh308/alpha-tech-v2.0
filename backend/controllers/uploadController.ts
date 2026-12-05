import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { env, getMaxUploadSizeBytes } from '../config/env.ts';
import { AVATAR_MAX_FILE_SIZE_BYTES, getImageStorageProvider } from '../services/storageService.ts';
import { scanOrphanedUploadsDryRun } from '../services/imageLifecycleService.ts';
import { handleControllerError } from '../utils/controllerError.ts';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp)$/i;
const ALLOWED_FOLDERS = new Set([
  'avatar',
  'product',
  'products',
  'banner',
  'banners',
  'brand',
  'brands',
  'category',
  'categories',
  'logo',
  'general',
]);

function createMulterUpload(maxFileSizeBytes: number) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxFileSizeBytes,
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      const mimeValid = ALLOWED_MIME_TYPES.has((file.mimetype || '').toLowerCase());
      const extValid = ALLOWED_EXTENSIONS.test(file.originalname || '');
      if (!mimeValid || !extValid) {
        return cb(new Error('Only JPG, JPEG, PNG, and WebP images are allowed.'));
      }
      cb(null, true);
    },
  });
}

export function createUploadImageMiddleware(maxBytesOverride?: number, maxMbOverride?: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const maxBytes = maxBytesOverride ?? getMaxUploadSizeBytes();
    const maxMb = maxMbOverride ?? env.UPLOAD_MAX_FILE_SIZE_MB;

    createMulterUpload(maxBytes).single('file')(req, res, (err: any) => {
      if (!err) return next();

      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({
            success: false,
            error: {
              code: 'FILE_TOO_LARGE',
              message: `Image size must not exceed ${maxMb} MB.`,
            },
          });
        }
        return res.status(400).json({
          success: false,
          error: { code: 'UPLOAD_ERROR', message: err.message },
        });
      }

      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_FILE_TYPE', message: err.message || 'Invalid image file.' },
      });
    });
  };
}

export const uploadSingleImageMiddleware = createUploadImageMiddleware();
export const uploadAvatarImageMiddleware = createUploadImageMiddleware(AVATAR_MAX_FILE_SIZE_BYTES, 2);

function getUploadFolder(req: Request): string {
  const raw = String(req.body?.folder || req.query?.folder || req.body?.purpose || 'general')
    .trim()
    .toLowerCase();
  if (!ALLOWED_FOLDERS.has(raw)) {
    return 'general';
  }
  return raw;
}

function detectImageMagicType(buffer: Buffer): 'jpeg' | 'png' | 'webp' | null {
  if (!buffer || buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return 'webp';
  }

  return null;
}

export interface ValidatedUploadedImage {
  extension: 'jpg' | 'png' | 'webp';
  mimeType: string;
}

export type ImageValidationResult =
  | { ok: true; data: ValidatedUploadedImage; error?: undefined }
  | { ok: false; data?: undefined; error: { status: number; code: string; message: string } };

export function validateUploadedImageFile(
  file: Express.Multer.File,
  maxBytes?: number,
  maxMbLabel?: number
): ImageValidationResult {
  if (!file || !file.buffer || file.buffer.length === 0) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'EMPTY_FILE',
        message: 'Uploaded image file is empty.',
      },
    };
  }

  if (maxBytes !== undefined && file.buffer.length > maxBytes) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'FILE_TOO_LARGE',
        message: `Image size must not exceed ${maxMbLabel ?? Math.round((maxBytes / (1024 * 1024)) * 10) / 10} MB.`,
      },
    };
  }

  const detectedType = detectImageMagicType(file.buffer);
  if (!detectedType) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'INVALID_FILE_CONTENT',
        message: 'File content does not match a valid JPG, PNG, or WebP image signature.',
      },
    };
  }

  const mime = (file.mimetype || '').toLowerCase();
  const ext = (file.originalname || '').toLowerCase();
  const typeMatchesMimeAndExt =
    (detectedType === 'jpeg' && (mime === 'image/jpeg' || mime === 'image/jpg') && /\.jpe?g$/i.test(ext)) ||
    (detectedType === 'png' && mime === 'image/png' && /\.png$/i.test(ext)) ||
    (detectedType === 'webp' && mime === 'image/webp' && /\.webp$/i.test(ext));

  if (!typeMatchesMimeAndExt) {
    return {
      ok: false,
      error: {
        status: 400,
        code: 'INVALID_FILE_CONTENT',
        message: 'File content signature does not match declared image type or extension.',
      },
    };
  }

  const extensionMap: Record<'jpeg' | 'png' | 'webp', 'jpg' | 'png' | 'webp'> = {
    jpeg: 'jpg',
    png: 'png',
    webp: 'webp',
  };

  return {
    ok: true,
    data: {
      extension: extensionMap[detectedType],
      mimeType: mime,
    },
  };
}

export async function uploadImage(req: Request, res: Response) {
  try {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Authentication required.' },
      });
    }

    const folder = getUploadFolder(req);
    const isAdmin = Boolean(req.user.roles?.some((r) => r === 'admin' || r === 'super_admin'));
    const isManager = Boolean(req.user.roles?.some((r) => r === 'manager'));
    const isProductFolder = folder === 'products' || folder === 'product';

    // Customers are restricted to avatars; managers may upload avatars and product images only
    if (folder !== 'avatar' && !isAdmin && !(isManager && isProductFolder)) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'FORBIDDEN',
          message: isManager
            ? 'Managers can only upload product or profile avatar images.'
            : 'Only authorized staff can upload catalog or CMS images.',
        },
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: { code: 'MISSING_FILE', message: 'No image file provided under field "file".' },
      });
    }

    const maxBytesForFolder = folder === 'avatar' ? AVATAR_MAX_FILE_SIZE_BYTES : getMaxUploadSizeBytes();
    const maxMbForFolder = folder === 'avatar' ? 2 : env.UPLOAD_MAX_FILE_SIZE_MB;

    const validated = validateUploadedImageFile(req.file, maxBytesForFolder, maxMbForFolder);
    if (!validated.ok || !validated.data) {
      return res.status(validated.error?.status || 400).json({
        success: false,
        error: {
          code: validated.error?.code || 'INVALID_FILE',
          message: validated.error?.message || 'Invalid image file.',
        },
      });
    }

    const storageProvider = getImageStorageProvider();
    const stored = await storageProvider.uploadImage({
      buffer: req.file.buffer,
      folder,
      extension: validated.data.extension,
      mimeType: validated.data.mimeType,
    });

    return res.status(201).json({
      success: true,
      url: stored.url,
      public_id: stored.public_id,
      provider: stored.provider,
      data: {
        url: stored.url,
        public_id: stored.public_id,
        provider: stored.provider,
      },
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'UPLOAD_FAILED', 'Upload:uploadImage');
  }
}

export async function getStorageOrphanScanReport(req: Request, res: Response) {
  try {
    const rawMinAge = req.query?.minAgeHours;
    const parsedMinAge = rawMinAge !== undefined ? Number(rawMinAge) : undefined;
    const minAgeHours =
      parsedMinAge !== undefined && Number.isFinite(parsedMinAge) ? parsedMinAge : undefined;

    const report = await scanOrphanedUploadsDryRun({ minAgeHours });
    return res.json({
      success: true,
      data: report,
    });
  } catch (error: any) {
    return handleControllerError(res, error, 'ORPHAN_SCAN_FAILED', 'Upload:getStorageOrphanScanReport');
  }
}
