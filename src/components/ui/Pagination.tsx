import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
  className?: string;
}

export function Pagination({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = 'items',
  className = '',
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const safePage = Math.max(1, Math.min(currentPage, totalPages));
  const startIdx = totalItems && pageSize ? (safePage - 1) * pageSize + 1 : null;
  const endIdx = totalItems && pageSize ? Math.min(safePage * pageSize, totalItems) : null;

  return (
    <div
      className={`flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 bg-white rounded-2xl border border-slate-200/80 ${className}`}
    >
      <div className="text-xs font-semibold text-slate-500 tabular-nums">
        {startIdx !== null && endIdx !== null && totalItems !== undefined ? (
          <>
            Showing <span className="text-slate-900 font-bold">{startIdx}–{endIdx}</span> of{' '}
            <span className="text-slate-900 font-bold">{totalItems}</span> {itemLabel}
          </>
        ) : (
          <>
            Page <span className="text-slate-900 font-bold">{safePage}</span> of{' '}
            <span className="text-slate-900 font-bold">{totalPages}</span>
          </>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          leftIcon={<ChevronLeft size={14} />}
        >
          Prev
        </Button>
        <span className="px-2.5 text-xs font-bold text-slate-700 tabular-nums">
          {safePage} / {totalPages}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          rightIcon={<ChevronRight size={14} />}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

export default Pagination;
