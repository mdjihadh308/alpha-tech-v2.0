import { z } from 'zod';
import { isPlaceholderOrWeakSecret } from '../config/env.ts';

function isStrongStaffPassword(password: string): boolean {
  if (password.length < 8 || password.length > 128) return false;
  if (isPlaceholderOrWeakSecret(password)) return false;
  const hasLetter = /[a-zA-Z]/.test(password);
  const hasDigitOrSymbol = /[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
  return hasLetter && hasDigitOrSymbol;
}

const strongPasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password cannot exceed 128 characters')
  .refine(
    isStrongStaffPassword,
    'Password must include letters and at least one number or symbol, and cannot be a common placeholder password'
  );

const optionalPhoneSchema = z
  .string()
  .trim()
  .refine(
    (val) => !val || /^[0-9+\-\s()]{7,24}$/.test(val),
    'Must be a valid phone number (7–24 digits/characters)'
  )
  .nullable()
  .optional()
  .or(z.literal(''));

export const createStaffSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(150, 'Full name cannot exceed 150 characters'),
    email: z.string().trim().email('Invalid email address format').max(191, 'Email is too long'),
    phone: optionalPhoneSchema,
    password: strongPasswordSchema,
    confirmPassword: z.string().optional(),
    role: z.string().trim().min(1, 'Role is required'),
    status: z.enum(['active', 'inactive']).default('active'),
  })
  .strict()
  .refine(
    (data) => data.confirmPassword === undefined || data.confirmPassword === data.password,
    {
      message: 'Passwords do not match',
      path: ['confirmPassword'],
    }
  );

export const updateStaffSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(150, 'Full name cannot exceed 150 characters')
      .optional(),
    email: z.string().trim().email('Invalid email address format').max(191, 'Email is too long').optional(),
    phone: optionalPhoneSchema,
    password: z.string().optional().or(z.literal('')),
    confirmPassword: z.string().optional().or(z.literal('')),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.password && data.password.length > 0) {
      if (!isStrongStaffPassword(data.password)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['password'],
          message:
            'Password must be 8–128 characters, include letters and a number or symbol, and avoid common passwords',
        });
      }
      if (data.confirmPassword !== undefined && data.confirmPassword !== data.password) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['confirmPassword'],
          message: 'Passwords do not match',
        });
      }
    }
  });

export const updateStaffStatusSchema = z
  .object({
    status: z.enum(['active', 'inactive', 'blocked']),
    reason: z.string().trim().max(255, 'Reason cannot exceed 255 characters').optional(),
  })
  .strict();

export const updateStaffRoleSchema = z
  .object({
    role: z.string().trim().min(1, 'Role is required'),
  })
  .strict();
