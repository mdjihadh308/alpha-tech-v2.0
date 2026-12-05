import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './Button';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';

const MODAL_WIDTHS: Record<ModalSize, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  '2xl': 'max-w-2xl',
  '3xl': 'max-w-4xl',
};

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  size?: ModalSize;
  zIndexClass?: string;
  closeOnBackdrop?: boolean;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  bodyClassName?: string;
  children: React.ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  size = 'lg',
  zIndexClass = 'z-[300]',
  closeOnBackdrop = true,
  headerActions,
  footer,
  bodyClassName = 'p-5 sm:p-6 space-y-5',
  children,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={closeOnBackdrop ? onClose : undefined}
      className={`fixed inset-0 bg-slate-900/60 backdrop-blur-xs ${zIndexClass} flex items-center justify-center p-3 sm:p-4 overflow-y-auto`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`bg-white w-full ${MODAL_WIDTHS[size]} rounded-2xl sm:rounded-3xl border border-slate-200/80 shadow-2xl overflow-hidden flex flex-col max-h-[92vh] my-auto`}
      >
        {(title || headerActions) && (
          <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-white shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              {icon && (
                <span className="w-9 h-9 rounded-xl bg-slate-50 border border-slate-100 text-[#2563EB] flex items-center justify-center shrink-0">
                  {icon}
                </span>
              )}
              <div className="min-w-0">
                {title && (
                  <h3 className="font-display font-bold text-base sm:text-lg text-[#0F172A] truncate">
                    {title}
                  </h3>
                )}
                {subtitle && (
                  <p className="text-xs text-slate-500 truncate mt-0.5">{subtitle}</p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {headerActions}
              <IconButton
                variant="ghost"
                size="sm"
                onClick={onClose}
                aria-label="Close modal"
                className="text-slate-500 hover:text-slate-900"
              >
                <X size={18} />
              </IconButton>
            </div>
          </div>
        )}

        <div className={`overflow-y-auto custom-scrollbar flex-1 ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <div className="px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export default Modal;
