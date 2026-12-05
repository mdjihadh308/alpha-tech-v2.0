const SENSITIVE_KEY_PATTERN =
  /(secret|api[_-]?key|token|password|credential|merchant|private[_-]?key|client[_-]?secret|app[_-]?secret|store[_-]?id|store[_-]?password|webhook[_-]?secret|signature|jwt)/i;

const ALLOWED_GLOBAL_KEYS = new Set([
  'id',
  'siteName',
  'siteName_bn',
  'company_name',
  'subtitle',
  'subtitle_bn',
  'address',
  'address_bn',
  'officeAddress',
  'topBarAddress',
  'topBarAddress_bn',
  'phone',
  'email',
  'bkashNumber',
  'nagadNumber',
  'free_delivery_min_amount',
  'cod_enabled',
  'bkash_enabled',
  'nagad_enabled',
  'topBar',
  'navigation',
  'flashDealsConfig',
  'testimonialsConfig',
  'whatsappBanner',
  'whyChooseUs',
  'aboutPage',
  'aboutUsContent',
  'contactPage',
  'filterFeatures',
  'footer',
  'paymentSettings',
  'openingNotice',
  'repairServices',
  'repair_services',
  'updated_at',
]);

const ALLOWED_TOP_BAR_KEYS = new Set([
  'freeShippingLimit',
  'phone',
  'whatsapp',
  'bkashNumber',
  'nagadNumber',
  'trackOrderUrl',
]);

const ALLOWED_PAYMENT_SETTINGS_KEYS = new Set([
  'bkashEnabled',
  'bkashNumber',
  'bkashType',
  'bkashAccountType',
  'bkashInstructions',
  'nagadEnabled',
  'nagadNumber',
  'nagadType',
  'nagadAccountType',
  'nagadInstructions',
  'codEnabled',
  'codMaxAmount',
  'defaultDeliveryFee',
  'freeShippingLimit',
  'updatedAt',
]);

const ALLOWED_FOOTER_KEYS = new Set([
  'description',
  'description_bn',
  'phone',
  'email',
  'copyrightText',
  'socials',
  'policies',
]);

const ALLOWED_SOCIAL_KEYS = new Set(['facebook', 'youtube', 'twitter', 'instagram']);
const ALLOWED_POLICY_KEYS = new Set(['privacy', 'terms', 'warranty']);
const ALLOWED_OPENING_NOTICE_KEYS = new Set([
  'enabled',
  'title',
  'title_bn',
  'description',
  'description_bn',
  'buttonText',
  'buttonText_bn',
  'image',
  'badge',
]);

function pickAllowed(obj: unknown, allowed: Set<string>): Record<string, any> | undefined {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) continue;
    if (!allowed.has(k) || v === undefined) continue;
    out[k] = v;
  }
  return out;
}

export function stripSensitiveSettingsFields<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveSettingsFields(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) continue;
    out[k] = stripSensitiveSettingsFields(v);
  }
  return out as T;
}

/**
 * Cleans legacy/sensitive/unlisted keys from an existing `global` siteConfig
 * document before merging updates and submitting to strict backend Zod schemas.
 */
export function sanitizeGlobalSiteConfigForSave(raw: unknown): Record<string, any> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cleaned = stripSensitiveSettingsFields(raw as Record<string, any>);
  const out: Record<string, any> = {};

  for (const [k, v] of Object.entries(cleaned)) {
    if (!ALLOWED_GLOBAL_KEYS.has(k) || v === undefined) continue;
    if (k === 'topBar') {
      const sub = pickAllowed(v, ALLOWED_TOP_BAR_KEYS);
      if (sub) out.topBar = sub;
      continue;
    }
    if (k === 'paymentSettings') {
      const sub = pickAllowed(v, ALLOWED_PAYMENT_SETTINGS_KEYS);
      if (sub) out.paymentSettings = sub;
      continue;
    }
    if (k === 'openingNotice') {
      const sub = pickAllowed(v, ALLOWED_OPENING_NOTICE_KEYS);
      if (sub) out.openingNotice = sub;
      continue;
    }
    if (k === 'footer') {
      const sub = pickAllowed(v, ALLOWED_FOOTER_KEYS);
      if (sub) {
        if (sub.socials) sub.socials = pickAllowed(sub.socials, ALLOWED_SOCIAL_KEYS);
        if (sub.policies) sub.policies = pickAllowed(sub.policies, ALLOWED_POLICY_KEYS);
        out.footer = sub;
      }
      continue;
    }
    if (k === 'navigation' && v && typeof v === 'object' && !Array.isArray(v)) {
      const rawNav = v as Record<string, any>;
      const cleanItems = Array.isArray(rawNav.items)
        ? rawNav.items.filter(
            (item: any) =>
              item &&
              typeof item === 'object' &&
              item.action !== 'all-categories' &&
              item.action !== 'categories-dropdown'
          )
        : [];
      const cleanCatSettings: Record<string, { showInNav?: boolean; icon?: string }> = {};
      if (rawNav.categorySettings && typeof rawNav.categorySettings === 'object' && !Array.isArray(rawNav.categorySettings)) {
        for (const [catId, cfg] of Object.entries(rawNav.categorySettings as Record<string, any>)) {
          if (!catId || !cfg || typeof cfg !== 'object') continue;
          const entry: { showInNav?: boolean; icon?: string } = {};
          if (typeof cfg.showInNav === 'boolean') entry.showInNav = cfg.showInNav;
          if (typeof cfg.icon === 'string' && cfg.icon.trim()) entry.icon = cfg.icon.trim().slice(0, 64);
          cleanCatSettings[catId] = entry;
        }
      }
      out.navigation = {
        items: cleanItems,
        ...(Object.keys(cleanCatSettings).length > 0 ? { categorySettings: cleanCatSettings } : {}),
      };
      continue;
    }
    out[k] = v;
  }

  return out;
}
