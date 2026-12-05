export type RoleName = 'customer' | 'manager' | 'admin' | 'super_admin';

export function normalizeRoles(roles?: string[] | null): string[] {
  if (!Array.isArray(roles)) return [];
  return roles.map((r) => String(r).trim()).filter(Boolean);
}

export function getPrimaryRole(roles?: string[] | null): RoleName {
  const list = normalizeRoles(roles);
  if (list.includes('super_admin')) return 'super_admin';
  if (list.includes('admin')) return 'admin';
  if (list.includes('manager')) return 'manager';
  return 'customer';
}

export function isStaffRole(roles?: string[] | null): boolean {
  const list = normalizeRoles(roles);
  return list.includes('manager') || list.includes('admin') || list.includes('super_admin');
}

export function isAdminOrAbove(roles?: string[] | null): boolean {
  const list = normalizeRoles(roles);
  return list.includes('admin') || list.includes('super_admin');
}

export function isSuperAdmin(roles?: string[] | null): boolean {
  return normalizeRoles(roles).includes('super_admin');
}

export function getRoleLabel(role: string, language: 'en' | 'bn' = 'en'): string {
  switch (role) {
    case 'super_admin':
      return language === 'bn' ? 'সুপার অ্যাডমিন' : 'Super Admin';
    case 'admin':
      return language === 'bn' ? 'অ্যাডমিন' : 'Admin';
    case 'manager':
      return language === 'bn' ? 'ম্যানেজার' : 'Manager';
    default:
      return language === 'bn' ? 'কাস্টমার' : 'Customer';
  }
}

const MANAGER_ALLOWED_TABS = new Set(['dashboard', 'products', 'orders']);
const SUPER_ADMIN_ONLY_TABS = new Set(['migration']);

export function canAccessAdminTab(roles: string[] | undefined | null, tab: string): boolean {
  if (!isStaffRole(roles)) return false;
  if (isSuperAdmin(roles)) return true;
  if (isAdminOrAbove(roles)) {
    return !SUPER_ADMIN_ONLY_TABS.has(tab);
  }
  return MANAGER_ALLOWED_TABS.has(tab);
}
