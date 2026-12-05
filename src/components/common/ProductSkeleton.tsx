import { Skeleton } from '@/components/ui';

export interface ProductSkeletonProps {
  key?: string | number;
  showBuyNow?: boolean;
}

export default function ProductSkeleton({ showBuyNow = true }: ProductSkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className="h-full bg-white rounded-2xl border border-slate-200/80 p-2.5 sm:p-3.5 flex flex-col justify-between shadow-xs"
    >
      <div>
        {/* Image Frame Matching ProductCard */}
        <div className="relative w-full aspect-square bg-[#F8FAFC] rounded-xl overflow-hidden flex items-center justify-center p-3 sm:p-4 mb-2.5 sm:mb-3">
          <Skeleton className="w-10 h-4 rounded-md absolute top-2 left-2" />
          <div className="absolute top-1.5 right-1.5 flex flex-col gap-1.5">
            <Skeleton className="w-8 h-8 rounded-full" />
            <Skeleton className="w-8 h-8 rounded-full" />
          </div>
          <Skeleton className="w-3/4 h-3/4 rounded-xl" />
        </div>

        {/* Brand & Rating Row Placeholder */}
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <Skeleton className="w-16 h-2.5 rounded" />
          <Skeleton className="w-9 h-3 rounded" />
        </div>

        {/* Two-Line Title Placeholder */}
        <div className="space-y-1.5 min-h-[2.35rem] sm:min-h-[2.5rem] mb-1.5">
          <Skeleton className="h-3.5 w-full rounded" />
          <Skeleton className="h-3.5 w-3/4 rounded" />
        </div>

        {/* Stock Row Placeholder */}
        <Skeleton className="h-3 w-20 rounded" />
      </div>

      {/* Pricing & Actions Footer Matching ProductCard */}
      <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-col gap-2">
        <div className="min-h-[2.25rem] flex items-center gap-2">
          <Skeleton className="h-4 sm:h-5 w-20 rounded" />
          <Skeleton className="h-3 w-12 rounded" />
        </div>

        {showBuyNow ? (
          <div className="grid grid-cols-2 gap-1.5">
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-9 w-full rounded-xl" />
          </div>
        ) : (
          <Skeleton className="h-9 w-full rounded-xl" />
        )}
      </div>
    </div>
  );
}

export interface ProductGridSkeletonProps {
  count?: number;
  columnsClassName?: string;
  showBuyNow?: boolean;
  label?: string;
}

export function ProductGridSkeleton({
  count = 10,
  columnsClassName = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 lg:gap-5',
  showBuyNow = true,
  label = 'Loading products...',
}: ProductGridSkeletonProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      className={columnsClassName}
    >
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }).map((_, index) => (
        <ProductSkeleton key={`product-skeleton-${index}`} showBuyNow={showBuyNow} />
      ))}
    </div>
  );
}
