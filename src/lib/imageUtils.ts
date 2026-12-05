const CLOUDINARY_HOST = 'res.cloudinary.com';
const IMAGE_UPLOAD_MARKER = '/image/upload/';

function canOptimizeBareCloudinaryUpload(rawUrl: string): { basePrefix: string; suffixPath: string; search: string; hash: string } | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /^(data:|blob:|\/)/i.test(trimmed)) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.hostname.toLowerCase() !== CLOUDINARY_HOST) return null;
  const markerIdx = parsed.pathname.indexOf(IMAGE_UPLOAD_MARKER);
  if (markerIdx === -1) return null;

  const beforeMarker = parsed.pathname.slice(0, markerIdx + IMAGE_UPLOAD_MARKER.length);
  const afterMarker = parsed.pathname.slice(markerIdx + IMAGE_UPLOAD_MARKER.length);
  if (!afterMarker) return null;

  const segments = afterMarker.split('/').filter(Boolean);
  if (segments.length === 0) return null;

  const firstSeg = segments[0];
  // Only inject default transforms when NO transformation segment exists before version/publicId.
  // Cloudinary transformation segments contain ',' or known transform prefixes like w_, c_, f_, q_, t_, etc.
  const isVersionSegment = /^v\d+$/.test(firstSeg);
  const looksLikeTransformSegment =
    !isVersionSegment &&
    (firstSeg.includes(',') || /^(?:w|h|c|f|q|g|ar|dpr|e|l|o|r|t|b|bo|u|a)_/i.test(firstSeg));

  if (looksLikeTransformSegment) {
    // Existing transformation present — preserve untouched to avoid conflicting or duplicate transforms
    return null;
  }

  return {
    basePrefix: `${parsed.origin}${beforeMarker}`,
    suffixPath: segments.join('/'),
    search: parsed.search,
    hash: parsed.hash,
  };
}

export function optimizeImageUrl(rawUrl?: string | null, targetWidth?: number): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  const cld = canOptimizeBareCloudinaryUpload(trimmed);
  if (!cld) return trimmed;

  const transforms = ['f_auto', 'q_auto'];
  if (targetWidth && Number.isFinite(targetWidth) && targetWidth > 0) {
    transforms.push('c_limit', `w_${Math.round(targetWidth)}`);
  }
  return `${cld.basePrefix}${transforms.join(',')}/${cld.suffixPath}${cld.search}${cld.hash}`;
}

export function buildResponsiveSrcSet(rawUrl?: string | null, widths?: number[]): string | undefined {
  if (!rawUrl || !widths || widths.length === 0) return undefined;
  const cld = canOptimizeBareCloudinaryUpload(rawUrl.trim());
  if (!cld) return undefined;

  const uniqueWidths = Array.from(
    new Set(widths.map((w) => Math.round(w)).filter((w) => Number.isFinite(w) && w > 0))
  ).sort((a, b) => a - b);

  if (uniqueWidths.length === 0) return undefined;

  return uniqueWidths
    .map((w) => `${cld.basePrefix}f_auto,q_auto,c_limit,w_${w}/${cld.suffixPath}${cld.search}${cld.hash} ${w}w`)
    .join(', ');
}

export function getBannerWebpCompanion(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/banners/')) return null;

  const qIdx = trimmed.indexOf('?');
  const pathOnly = qIdx === -1 ? trimmed : trimmed.slice(0, qIdx);
  const query = qIdx === -1 ? '' : trimmed.slice(qIdx);

  if (!/\.(jpe?g|png)$/i.test(pathOnly)) return null;
  return `${pathOnly.replace(/\.(jpe?g|png)$/i, '.webp')}${query}`;
}

export function appendVersionQuery(rawUrl?: string | null, version?: string | number | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || !version || /^(data:|blob:)/i.test(trimmed)) return trimmed;

  let versionToken = '';
  if (typeof version === 'number') {
    versionToken = String(version);
  } else {
    const ms = Date.parse(version);
    versionToken = Number.isNaN(ms) ? encodeURIComponent(version) : String(ms);
  }
  if (!versionToken) return trimmed;

  // For local static paths (/banners/, /uploads/), append ?v=... cleanly
  if (trimmed.startsWith('/')) {
    const hashIdx = trimmed.indexOf('#');
    const hash = hashIdx === -1 ? '' : trimmed.slice(hashIdx);
    const noHash = hashIdx === -1 ? trimmed : trimmed.slice(0, hashIdx);
    const sep = noHash.includes('?') ? '&' : '?';
    if (/[?&]v=/.test(noHash)) return trimmed;
    return `${noHash}${sep}v=${versionToken}${hash}`;
  }

  return trimmed;
}
