import React, { useState, useEffect } from 'react';
import { Cpu } from 'lucide-react';
import { buildResponsiveSrcSet, optimizeImageUrl } from '@/lib/imageUtils';

interface SafeImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  alt: string;
  fallback?: React.ReactNode;
  fallbackClassName?: string;
  fallbackIconSize?: number;
  targetWidth?: number;
  responsiveWidths?: number[];
  fetchPriority?: 'high' | 'low' | 'auto';
}

export default function SafeImage({
  src,
  alt,
  className = '',
  fallback,
  fallbackClassName = '',
  fallbackIconSize = 24,
  targetWidth,
  responsiveWidths,
  sizes,
  srcSet,
  decoding = 'async',
  referrerPolicy = 'no-referrer',
  onError,
  ...rest
}: SafeImageProps) {
  const rawNormalized = typeof src === 'string' ? src.trim() : '';
  const optimizedSrc = optimizeImageUrl(rawNormalized, targetWidth);
  const computedSrcSet = srcSet || buildResponsiveSrcSet(rawNormalized, responsiveWidths);
  const [failed, setFailed] = useState(!optimizedSrc);

  useEffect(() => {
    setFailed(!optimizedSrc);
  }, [optimizedSrc]);

  if (failed || !optimizedSrc) {
    if (fallback) {
      return <>{fallback}</>;
    }
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex items-center justify-center bg-slate-50 text-slate-300 ${fallbackClassName || className}`}
      >
        <Cpu size={fallbackIconSize} strokeWidth={1.6} aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={optimizedSrc}
      srcSet={computedSrcSet}
      sizes={computedSrcSet ? sizes : undefined}
      alt={alt}
      decoding={decoding}
      referrerPolicy={referrerPolicy}
      className={className}
      onError={(e) => {
        setFailed(true);
        onError?.(e);
      }}
      {...rest}
    />
  );
}
