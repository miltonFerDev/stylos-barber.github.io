import { domainError } from '../../domain/errors';
import type { CommandContext, Result, RoleCode, UserId } from '../../domain/types';
import { hasEvidencePermission, type EvidencePermissionAction } from '../domain/permissions';

/**
 * Interfaz local de resolución de roles (misma forma que la del sistema
 * contable), para no acoplar el módulo de evidencia a la aplicación financiera.
 * En el cableado se inyecta la implementación Supabase existente.
 */
export type RoleRepository = {
  findUserRoles(userId: UserId): Promise<RoleCode[]>;
  findActiveDelegations(userId: UserId, at: string): Promise<RoleCode[]>;
};

export type EvidenceAuthorizer = (
  ctx: CommandContext,
  action: EvidencePermissionAction
) => Promise<Result<void>>;

/**
 * Autorizador de evidencia: resuelve roles (directos + delegados) y consulta
 * la matriz propia (EVIDENCE_RBAC_MATRIX), no la financiera.
 */
export class EvidencePermissionService {
  constructor(private readonly deps: { roles: RoleRepository }) {}

  async authorize(ctx: CommandContext, action: EvidencePermissionAction): Promise<Result<void>> {
    const effectiveRoles = await this.rolesOf(ctx);

    if (!hasEvidencePermission(effectiveRoles, action)) {
      return {
        ok: false,
        error: domainError('PERMISSION_DENIED', 'No tenes permiso para realizar esta accion.', false, {
          action,
          roles: effectiveRoles,
        }),
      };
    }

    return { ok: true, value: undefined };
  }

  async rolesOf(ctx: CommandContext): Promise<RoleCode[]> {
    const [directRoles, delegatedRoles] = await Promise.all([
      this.deps.roles.findUserRoles(ctx.actorUserId),
      this.deps.roles.findActiveDelegations(ctx.actorUserId, ctx.now),
    ]);
    return Array.from(new Set([...directRoles, ...delegatedRoles]));
  }
}
