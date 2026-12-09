import type { AdminRole } from '../types/index.ts';

export interface RbacUserLike {
  role?: string | null;
  adminRole?: AdminRole | string | null;
  admin_role?: AdminRole | string | null;
  status?: string | null;
}

/**
 * Helper unique RBAC : retourne true uniquement si l'utilisateur est actif
 * et possède le rôle Super Administrateur (adminRole === 'super_admin' ou role === 'super_admin').
 */
export function isSuperAdminUser(user: RbacUserLike | null | undefined): boolean {
  if (!user) return false;
  if (user.status !== 'active') return false;
  const resolvedAdminRole = user.adminRole ?? user.admin_role ?? undefined;
  return resolvedAdminRole === 'super_admin' || user.role === 'super_admin';
}
