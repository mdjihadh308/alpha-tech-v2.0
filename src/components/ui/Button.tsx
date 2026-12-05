import React, { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'success';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  pill?: boolean;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2563EB] hover:bg-[#1E3A8A] text-white border border-transparent shadow-xs shadow-[#2563EB]/20',
  secondary:
    'bg-[#0F172A] hover:bg-[#1E293B] text-white border border-transparent shadow-xs',
  outline:
    'bg-white hover:bg-slate-50 text-slate-700 hover:text-[#2563EB] border border-slate-200 hover:border-[#2563EB]/60 shadow-2xs',
  ghost:
    'bg-transparent hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-transparent',
  danger:
    'bg-red-600 hover:bg-red-700 text-white border border-transparent shadow-xs shadow-red-600/20',
  success:
    'bg-emerald-600 hover:bg-emerald-700 text-white border border-transparent shadow-xs shadow-emerald-600/20',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-xs gap-1.5',
  md: 'h-11 px-5 text-sm gap-2',
  lg: 'h-12 px-6 text-sm sm:text-base gap-2.5',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'w-9 h-9 p-0',
  md: 'w-11 h-11 p-0',
  lg: 'w-12 h-12 p-0',
};

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  iconOnly = false,
  pill = false,
  fullWidth = false,
}: ButtonStyleOptions = {}): string {
  const base =
    'inline-flex items-center justify-center font-bold leading-none transition-all duration-150 cursor-pointer select-none whitespace-nowrap active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 focus-visible:ring-offset-1 disabled:opacity-50 disabled:pointer-events-none disabled:cursor-not-allowed shrink-0';
  const sizeClass = iconOnly ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size];
  const radiusClass = pill ? 'rounded-full' : 'rounded-xl';
  const widthClass = fullWidth ? 'w-full' : '';

  return [base, VARIANT_CLASSES[variant], sizeClass, radiusClass, widthClass]
    .filter(Boolean)
    .join(' ');
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconOnly?: boolean;
  pill?: boolean;
  fullWidth?: boolean;
  loading?: boolean;
  loadingText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  className?: string;
  children?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      iconOnly = false,
      pill = false,
      fullWidth = false,
      loading = false,
      loadingText,
      leftIcon,
      rightIcon,
      disabled,
      type = 'button',
      className = '',
      children,
      ...rest
    }: ButtonProps,
    ref
  ) => {
    const isDisabled = Boolean(disabled || loading);
    const spinnerSize = size === 'sm' ? 14 : size === 'lg' ? 18 : 16;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={`${buttonClasses({ variant, size, iconOnly, pill, fullWidth })} ${className}`}
        {...rest}
      >
        {loading ? (
          <>
            <Loader2 size={spinnerSize} className="animate-spin shrink-0" aria-hidden="true" />
            {!iconOnly && (
              <span>{loadingText || children}</span>
            )}
          </>
        ) : (
          <>
            {leftIcon && <span className="inline-flex items-center justify-center shrink-0">{leftIcon}</span>}
            {children}
            {rightIcon && <span className="inline-flex items-center justify-center shrink-0">{rightIcon}</span>}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';

export interface IconButtonProps extends Omit<ButtonProps, 'iconOnly' | 'leftIcon' | 'rightIcon'> {
  'aria-label': string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ size = 'md', variant = 'ghost', className = '', ...rest }, ref) => {
    return (
      <Button
        ref={ref}
        iconOnly
        size={size}
        variant={variant}
        className={className}
        {...rest}
      />
    );
  }
);

IconButton.displayName = 'IconButton';

export default Button;
