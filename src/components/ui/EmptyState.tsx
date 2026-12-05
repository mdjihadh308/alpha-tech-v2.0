import React from 'react';
import { PackageOpen, AlertCircle, RotateCw } from 'lucide-react';
import { Button } from './Button';

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  tone?: 'neutral' | 'error';
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  tone = 'neutral',
  className = '',
}: EmptyStateProps) {
  const isError = tone === 'error';

  return (
    <div
      className={`bg-white rounded-2xl sm:rounded-3xl border ${
        isError ? 'border-red-200/80' : 'border-slate-200/80'
      } p-8 sm:p-12 text-center flex flex-col items-center justify-center shadow-2xs ${className}`}
    >
      <div
        className={`w-14 h-14 rounded-2xl flex items-center justify-center mb-4 ${
          isError
            ? 'bg-red-50 text-red-600 border border-red-100'
            : 'bg-slate-50 text-slate-400 border border-slate-100'
        }`}
      >
        {icon || (isError ? <AlertCircle size={26} /> : <PackageOpen size={26} />)}
      </div>

      <h3 className="font-display font-bold text-base sm:text-lg text-[#0F172A] mb-1.5">
        {title}
      </h3>

      {description && (
        <p className="text-xs sm:text-sm text-slate-500 max-w-md leading-relaxed mb-5">
          {description}
        </p>
      )}

      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {secondaryActionLabel && onSecondaryAction && (
            <Button variant="outline" size="sm" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          )}
          {actionLabel && onAction && (
            <Button
              variant={isError ? 'primary' : 'primary'}
              size="sm"
              leftIcon={isError ? <RotateCw size={14} /> : undefined}
              onClick={onAction}
            >
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export default EmptyState;
