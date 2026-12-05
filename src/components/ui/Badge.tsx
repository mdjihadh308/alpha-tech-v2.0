import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeVariant =
  | 'neutral'
  | 'primary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'dark';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  key?: string | number;
  variant?: BadgeVariant;
  pill?: boolean;
  dot?: boolean;
  className?: string;
  children?: ReactNode;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  primary: 'bg-blue-50 text-[#2563EB] border-blue-200',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  info: 'bg-sky-50 text-sky-700 border-sky-200',
  dark: 'bg-[#0F172A] text-white border-[#0F172A]',
};

const DOT_COLORS: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-400',
  primary: 'bg-[#2563EB]',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-red-500',
  info: 'bg-sky-500',
  dark: 'bg-[#38BDF8]',
};

export function Badge({
  variant = 'neutral',
  pill = false,
  dot = false,
  className = '',
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-bold tracking-wide border tabular-nums whitespace-nowrap ${
        pill ? 'rounded-full' : 'rounded-lg'
      } ${BADGE_VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT_COLORS[variant]}`} />}
      {children}
    </span>
  );
}

export default Badge;
