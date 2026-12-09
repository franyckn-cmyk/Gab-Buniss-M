import type { Request, Response } from 'express';
import { dbLogAdminAction, dbUpdateUserRole, type RoleUpdateResult } from './db.ts';
import type { AdminAuditLog, AdminRole } from '../types/index.ts';

export interface AuthenticatedAdminCaller {
  id: string;
  name: string;
  email: string;
  role: 'visitor' | 'business_owner' | 'admin';
  adminRole?: AdminRole;
}

export interface RoleUpdateHandlerDeps {
  updateUserRole?: (
    targetId: string,
    role: string,
    adminRole: AdminRole | string | undefined,
    adminUser: { id: string; role: string; adminRole?: AdminRole | string }
  ) => Promise<RoleUpdateResult | null>;
  logAction?: (
    user: AuthenticatedAdminCaller,
    action: AdminAuditLog['action'],
    targetType: AdminAuditLog['targetType'],
    targetId: string,
    targetName: string,
    details: string
  ) => Promise<any>;
}

export function createUpdateUserRoleHandler(deps: RoleUpdateHandlerDeps = {}) {
  const updateUserRole = deps.updateUserRole ?? dbUpdateUserRole;
  const logAction = deps.logAction ?? dbLogAdminAction;

  return async (req: Request, res: Response) => {
    const targetId = String(req.params.id || '').trim();
    const { role, adminRole } = req.body || {};
    const admin = (req as any).user as AuthenticatedAdminCaller | undefined;

    if (!admin || admin.role !== 'admin') {
      res.status(403).json({ error: 'Accès interdit. Droits administrateur requis.' });
      return;
    }

    if (admin.adminRole === 'moderator') {
      res.status(403).json({
        error: 'Action refusée : un modérateur ne dispose pas des droits pour modifier les rôles utilisateurs.'
      });
      return;
    }

    const callerIsSuperAdmin = admin.adminRole === 'super_admin';
    const rawRole = String(role || '').trim();
    const rawAdminRole =
      adminRole !== undefined && adminRole !== null && String(adminRole).trim() !== ''
        ? String(adminRole).trim()
        : undefined;
    const requestsAdminOrSuperAdmin =
      rawRole === 'admin' ||
      rawRole === 'super_admin' ||
      rawAdminRole === 'admin' ||
      rawAdminRole === 'super_admin';

    if (requestsAdminOrSuperAdmin && !callerIsSuperAdmin) {
      res.status(403).json({
        error:
          'Action refusée : seul un Super Administrateur peut attribuer ou modifier un rôle Administrateur ou Super Administrateur.'
      });
      return;
    }

    if (admin.id && targetId && admin.id === targetId && !callerIsSuperAdmin) {
      res.status(403).json({
        error:
          'Action refusée : vous ne pouvez pas modifier votre propre rôle. Seul un Super Administrateur est habilité à effectuer cette opération.'
      });
      return;
    }

    try {
      const updated = await updateUserRole(targetId, role, adminRole, admin);
      if (!updated) {
        res.status(404).json({
          error: 'Impossible de mettre à jour le rôle (utilisateur introuvable ou table non migrée).'
        });
        return;
      }

      try {
        await logAction(
          admin,
          'update_user',
          'user',
          targetId,
          `Utilisateur ${targetId}`,
          `Modification du rôle par ${admin.email} (${admin.adminRole || 'admin'}) : ${updated.previousRole || '?'}${
            updated.previousAdminRole ? `/${updated.previousAdminRole}` : ''
          } -> ${updated.role}${updated.adminRole ? `/${updated.adminRole}` : ''}`
        );
      } catch (logErr) {
        console.warn('Avertissement journal audit update_user:', logErr);
      }

      res.json({
        success: true,
        message: 'Rôle mis à jour',
        role: updated.role,
        adminRole: updated.adminRole,
        user: {
          id: updated.id,
          role: updated.role,
          adminRole: updated.adminRole
        }
      });
    } catch (error: any) {
      const status = typeof error?.statusCode === 'number' ? error.statusCode : 500;
      res.status(status).json({ error: error?.message || 'Erreur lors de la mise à jour du rôle.' });
    }
  };
}
