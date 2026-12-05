import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { LogoSettings } from '@/types';
import { apiFetch } from '@/lib/apiClient';
import { DynamicLucideIcon } from '@/lib/lucideIconMap';

const LOGO_STORAGE_KEY = 'alpha_tech_logo_settings_v1';
const DEFAULT_BRAND_NAME = 'Alpha Tech';
const DEFAULT_FAVICON = '/favicon.jpg';

export interface StoredLogoState {
  id: string;
  logo_url: string;
  mobile_logo_url: string;
  favicon_url: string;
  site_name: string;
  logo_status: 'enabled' | 'disabled';
  office_address?: string;
  phone_number?: string;
  support_email?: string;
  address?: string;
  phone?: string;
  email?: string;
  updated_at?: any;
  logoVersion: number;
}

const DEFAULT_LOGO_STATE: StoredLogoState = {
  id: 'global',
  logo_url: '',
  mobile_logo_url: '',
  favicon_url: '',
  site_name: DEFAULT_BRAND_NAME,
  logo_status: 'enabled',
  logoVersion: 1,
};

function sanitizeBrandName(raw?: string | null): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed || /bismillah/i.test(trimmed)) {
    return DEFAULT_BRAND_NAME;
  }
  return trimmed;
}

export function resolveLogoAssetUrl(rawUrl?: string | null, version?: number): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  if (/^(data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }

  if (/^https?:\/\//i.test(trimmed)) {
    if (!version) return trimmed;
    try {
      const parsed = new URL(trimmed);
      parsed.searchParams.set('v', String(version));
      return parsed.toString();
    } catch {
      const sep = trimmed.includes('?') ? '&' : '?';
      return `${trimmed}${sep}v=${version}`;
    }
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  const normalizedPath = trimmed.startsWith('./')
    ? `/${trimmed.slice(2)}`
    : trimmed.startsWith('/')
      ? trimmed
      : `/${trimmed}`;

  if (!version) return normalizedPath;
  const sep = normalizedPath.includes('?') ? '&' : '?';
  return `${normalizedPath}${sep}v=${version}`;
}

function normalizeState(raw: Partial<LogoSettings> & { logoVersion?: number } | null | undefined, prevVersion?: number): StoredLogoState {
  if (!raw) return DEFAULT_LOGO_STATE;
  const version = raw.logoVersion || prevVersion || Date.now();
  return {
    id: raw.id || 'global',
    logo_url: typeof raw.logo_url === 'string' ? raw.logo_url.trim() : '',
    mobile_logo_url: typeof raw.mobile_logo_url === 'string' ? raw.mobile_logo_url.trim() : '',
    favicon_url: typeof raw.favicon_url === 'string' ? raw.favicon_url.trim() : '',
    site_name: sanitizeBrandName(raw.site_name),
    logo_status: raw.logo_status === 'disabled' ? 'disabled' : 'enabled',
    office_address: raw.office_address,
    phone_number: raw.phone_number,
    support_email: raw.support_email,
    address: raw.address,
    phone: raw.phone,
    email: raw.email,
    updated_at: raw.updated_at,
    logoVersion: version,
  };
}

function readCachedLogoState(): StoredLogoState {
  try {
    const serialized = localStorage.getItem(LOGO_STORAGE_KEY);
    if (!serialized) return DEFAULT_LOGO_STATE;
    const parsed = JSON.parse(serialized);
    return normalizeState(parsed, parsed?.logoVersion);
  } catch {
    return DEFAULT_LOGO_STATE;
  }
}

function writeCachedLogoState(state: StoredLogoState): void {
  try {
    localStorage.setItem(LOGO_STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Could not cache logo settings:', err);
  }
}

interface LogoContextType {
  logoSettings: StoredLogoState;
  loading: boolean;
  desktopLogoUrl: string;
  mobileLogoUrl: string;
  faviconUrl: string;
  brandName: string;
  brandFirstWord: string;
  brandRestWords: string;
  logoEnabled: boolean;
  getLogoSrc: (variant?: 'desktop' | 'mobile') => string;
  updateLogoSettings: (partial: Partial<LogoSettings>) => Promise<void>;
}

const LogoContext = createContext<LogoContextType | undefined>(undefined);

export function LogoProvider({ children }: { children: React.ReactNode }) {
  const [logoSettings, setLogoSettings] = useState<StoredLogoState>(() => readCachedLogoState());
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    const candidateFavicon =
      logoSettings.favicon_url && !logoSettings.favicon_url.includes('unsplash.com')
        ? resolveLogoAssetUrl(logoSettings.favicon_url, logoSettings.logoVersion)
        : DEFAULT_FAVICON;

    let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.getElementsByTagName('head')[0]?.appendChild(link);
    }
    if (link.href !== candidateFavicon) {
      link.href = candidateFavicon;
    }
  }, [logoSettings.favicon_url, logoSettings.logoVersion]);

  useEffect(() => {
    let isMounted = true;
    async function loadBackendLogo() {
      try {
        const res = await apiFetch('/api/settings/logo_settings');
        if (isMounted && res?.success && res.data && Object.keys(res.data).length > 0) {
          const normalized = normalizeState(res.data);
          setLogoSettings(normalized);
          writeCachedLogoState(normalized);
        }
      } catch (err) {
        console.warn('Backend logo sync failed, using cached settings', err);
      }
    }
    loadBackendLogo();
    return () => { isMounted = false; };
  }, []);

  const updateLogoSettings = useCallback(async (partial: Partial<LogoSettings>) => {
    const now = Date.now();
    const cleanPayload = {
      ...partial,
      updated_at: new Date(now).toISOString(),
    };

    // Persist to backend REST API first before updating local state or cache
    const res = await apiFetch('/api/settings/logo_settings', {
      method: 'PUT',
      body: JSON.stringify(cleanPayload),
    });

    if (!res?.success) {
      throw new Error(res?.error?.message || res?.message || 'Failed to persist logo settings');
    }

    const persisted = res.data && typeof res.data === 'object' ? res.data : cleanPayload;

    setLogoSettings((prev) => {
      const next = normalizeState(
        {
          ...prev,
          ...persisted,
          logoVersion: now,
        },
        now
      );
      writeCachedLogoState(next);
      return next;
    });
  }, []);

  const logoEnabled = logoSettings.logo_status !== 'disabled';

  const desktopLogoUrl = useMemo(() => {
    if (!logoEnabled) return '';
    const raw = logoSettings.logo_url || logoSettings.mobile_logo_url;
    return resolveLogoAssetUrl(raw, logoSettings.logoVersion);
  }, [logoEnabled, logoSettings.logo_url, logoSettings.mobile_logo_url, logoSettings.logoVersion]);

  const mobileLogoUrl = useMemo(() => {
    if (!logoEnabled) return '';
    const raw = logoSettings.mobile_logo_url || logoSettings.logo_url;
    return resolveLogoAssetUrl(raw, logoSettings.logoVersion);
  }, [logoEnabled, logoSettings.mobile_logo_url, logoSettings.logo_url, logoSettings.logoVersion]);

  const faviconUrl = useMemo(() => {
    if (!logoSettings.favicon_url || logoSettings.favicon_url.includes('unsplash.com')) {
      return DEFAULT_FAVICON;
    }
    return resolveLogoAssetUrl(logoSettings.favicon_url, logoSettings.logoVersion);
  }, [logoSettings.favicon_url, logoSettings.logoVersion]);

  const brandName = useMemo(() => sanitizeBrandName(logoSettings.site_name), [logoSettings.site_name]);

  const { brandFirstWord, brandRestWords } = useMemo(() => {
    const parts = brandName.trim().split(/\s+/);
    return {
      brandFirstWord: (parts[0] || 'ALPHA').toUpperCase(),
      brandRestWords: (parts.slice(1).join(' ') || '').toUpperCase(),
    };
  }, [brandName]);

  const getLogoSrc = useCallback(
    (variant: 'desktop' | 'mobile' = 'desktop') => {
      return variant === 'mobile' ? mobileLogoUrl : desktopLogoUrl;
    },
    [desktopLogoUrl, mobileLogoUrl]
  );

  const value = useMemo<LogoContextType>(
    () => ({
      logoSettings,
      loading,
      desktopLogoUrl,
      mobileLogoUrl,
      faviconUrl,
      brandName,
      brandFirstWord,
      brandRestWords,
      logoEnabled,
      getLogoSrc,
      updateLogoSettings,
    }),
    [
      logoSettings,
      loading,
      desktopLogoUrl,
      mobileLogoUrl,
      faviconUrl,
      brandName,
      brandFirstWord,
      brandRestWords,
      logoEnabled,
      getLogoSrc,
      updateLogoSettings,
    ]
  );

  return <LogoContext.Provider value={value}>{children}</LogoContext.Provider>;
}

export function useLogo(): LogoContextType {
  const ctx = useContext(LogoContext);
  if (!ctx) {
    throw new Error('useLogo must be used within a LogoProvider');
  }
  return ctx;
}

interface BrandLogoMarkProps {
  variant?: 'responsive' | 'desktop' | 'mobile';
  imgClassName?: string;
  containerClassName?: string;
  fallbackClassName?: string;
  fallbackIcon?: string;
  fallbackIconClassName?: string;
  fallbackIconSize?: number;
}

export function BrandLogoMark({
  variant = 'responsive',
  imgClassName = 'h-full w-auto max-w-full object-contain',
  containerClassName = 'h-8 sm:h-11 min-w-8 sm:min-w-11 max-w-[120px] sm:max-w-[156px] rounded-lg sm:rounded-xl bg-white border border-slate-100/90 p-1 flex items-center justify-center shadow-sm shrink-0 overflow-hidden',
  fallbackClassName = 'w-8 h-8 sm:w-11 sm:h-11 rounded-lg sm:rounded-xl bg-gradient-to-tr from-[#1E3A8A] via-[#2563EB] to-[#38BDF8] flex items-center justify-center text-white shadow-sm sm:shadow-md shadow-[#2563EB]/25 group-hover:scale-105 transition-transform shrink-0',
  fallbackIcon = 'devices',
  fallbackIconClassName = '',
  fallbackIconSize = 20,
}: BrandLogoMarkProps) {
  const { desktopLogoUrl, mobileLogoUrl, brandName } = useLogo();
  const [desktopFailed, setDesktopFailed] = useState(false);
  const [mobileFailed, setMobileFailed] = useState(false);

  useEffect(() => {
    setDesktopFailed(false);
  }, [desktopLogoUrl]);

  useEffect(() => {
    setMobileFailed(false);
  }, [mobileLogoUrl]);

  const showDesktopImg = Boolean(desktopLogoUrl) && !desktopFailed;
  const showMobileImg = Boolean(mobileLogoUrl) && !mobileFailed;

  if (variant === 'desktop') {
    if (!showDesktopImg) {
      return (
        <div className={fallbackClassName}>
          <DynamicLucideIcon name={fallbackIcon} size={fallbackIconSize} className={fallbackIconClassName} />
        </div>
      );
    }
    return (
      <div className={containerClassName}>
        <img
          src={desktopLogoUrl}
          alt={brandName}
          width={140}
          height={44}
          className={imgClassName}
          referrerPolicy="no-referrer"
          onError={() => setDesktopFailed(true)}
        />
      </div>
    );
  }

  if (variant === 'mobile') {
    if (!showMobileImg) {
      return (
        <div className={fallbackClassName}>
          <DynamicLucideIcon name={fallbackIcon} size={fallbackIconSize} className={fallbackIconClassName} />
        </div>
      );
    }
    return (
      <div className={containerClassName}>
        <img
          src={mobileLogoUrl}
          alt={brandName}
          width={120}
          height={40}
          className={imgClassName}
          referrerPolicy="no-referrer"
          onError={() => setMobileFailed(true)}
        />
      </div>
    );
  }

  if (!showDesktopImg && !showMobileImg) {
    return (
      <div className={fallbackClassName}>
        <DynamicLucideIcon name={fallbackIcon} size={fallbackIconSize} className={fallbackIconClassName} />
      </div>
    );
  }

  return (
    <div className={containerClassName}>
      {showMobileImg ? (
        <img
          src={mobileLogoUrl}
          alt={brandName}
          width={120}
          height={40}
          className={`${imgClassName} md:hidden`}
          referrerPolicy="no-referrer"
          onError={() => setMobileFailed(true)}
        />
      ) : (
        <DynamicLucideIcon
          name={fallbackIcon}
          size={fallbackIconSize}
          className={`${fallbackIconClassName} text-[#2563EB] md:hidden`}
        />
      )}
      {showDesktopImg ? (
        <img
          src={desktopLogoUrl}
          alt={brandName}
          width={140}
          height={44}
          className={`${imgClassName} hidden md:block`}
          referrerPolicy="no-referrer"
          onError={() => setDesktopFailed(true)}
        />
      ) : (
        <DynamicLucideIcon
          name={fallbackIcon}
          size={fallbackIconSize}
          className={`${fallbackIconClassName} text-[#2563EB] hidden md:block`}
        />
      )}
    </div>
  );
}
