import type { UserProfile, UserRole } from '../types/legalbd.ts';

export function canAccessTab(role: UserRole | undefined, tab: string): boolean {
  if (!role) {
    return tab === 'overview' || tab === 'ai' || tab === 'citizen';
  }
  if (role === 'admin') {
    return true; // Admin can access all tabs
  }
  switch (tab) {
    case 'overview':
    case 'ai':
      return true;
    case 'citizen':
      return ['citizen', 'udc', 'dlao', 'chairman', 'case_support', 'lawyer', 'mediator'].includes(role);
    case 'dlao':
      return ['dlao', 'chairman', 'case_support', 'lawyer', 'udc'].includes(role);
    case 'mediation':
      return ['mediator', 'dlao', 'chairman', 'case_support', 'lawyer'].includes(role);
    case 'supervisory':
      return ['chairman', 'dlao', 'case_support'].includes(role);
    default:
      return false;
  }
}

export function canViewStaffRoster(role: UserRole | undefined): boolean {
  if (!role) return false;
  return ['admin', 'dlao', 'chairman', 'case_support', 'udc', 'lawyer', 'mediator'].includes(role);
}

export function canManageUserRoles(role: UserRole | undefined): boolean {
  if (!role) return false;
  return role === 'admin';
}

export function canExecuteAiEval(role: UserRole | undefined): boolean {
  if (!role) return false;
  return ['admin', 'chairman', 'dlao', 'case_support', 'lawyer'].includes(role);
}

export function canSubmitCitizenDraft(role: UserRole | undefined): boolean {
  return role === 'citizen' || role === 'udc';
}

export function getDefaultTabForRole(
  role: UserRole
): 'citizen' | 'dlao' | 'mediation' | 'supervisory' {
  if (role === 'dlao' || role === 'lawyer' || role === 'case_support') {
    return 'dlao';
  }
  if (role === 'chairman' || role === 'admin') {
    return 'supervisory';
  }
  if (role === 'mediator') {
    return 'mediation';
  }
  return 'citizen';
}

/**
 * Resolves the initial Firestore profile role during public registration or first-time login.
 * Never assigns privileged staff roles from client email patterns or demo presets.
 * Only the verified primary bootstrapped administrator receives 'admin'; all other accounts start as 'citizen'.
 */
export function resolveInitialProfileRole(params: {
  email?: string | null;
  emailVerified?: boolean;
  bootstrappedAdminEmail: string;
}): UserRole {
  const cleanEmail = (params.email || '').trim().toLowerCase();
  const cleanAdminEmail = params.bootstrappedAdminEmail.trim().toLowerCase();
  if (Boolean(params.emailVerified) && cleanAdminEmail && cleanEmail === cleanAdminEmail) {
    return 'admin';
  }
  return 'citizen';
}

export interface AdminUserFilterOptions {
  search?: string;
  role?: string;
  district?: string;
}

export function filterAdminUsers(
  users: readonly UserProfile[],
  options: AdminUserFilterOptions
): UserProfile[] {
  const cleanSearch = (options.search || '').trim().toLowerCase();
  const cleanRole = (options.role || 'all').trim().toLowerCase();
  const cleanDistrict = (options.district || 'all').trim().toLowerCase();

  return users.filter((u) => {
    if (cleanRole !== 'all' && cleanRole !== '' && (u.role || '').toLowerCase() !== cleanRole) {
      return false;
    }
    if (
      cleanDistrict !== 'all' &&
      cleanDistrict !== '' &&
      (u.district || '').trim().toLowerCase() !== cleanDistrict
    ) {
      return false;
    }
    if (!cleanSearch) {
      return true;
    }
    const haystack = [
      u.displayName,
      u.uid,
      u.email,
      u.district,
      u.role,
      u.barCouncilId,
      u.specialization,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(cleanSearch);
  });
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number
): { items: T[]; currentPage: number; totalPages: number } {
  const safePageSize = Math.max(1, Math.floor(pageSize));
  const totalPages = Math.max(1, Math.ceil(items.length / safePageSize));
  const currentPage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const start = (currentPage - 1) * safePageSize;
  return {
    items: items.slice(start, start + safePageSize),
    currentPage,
    totalPages,
  };
}

