import type { RoleCode } from '../../domain/types';

export type EvidencePermissionAction =
  | 'VIEW_EVIDENCIA'
  | 'CONFIRM_ARQUEO'
  | 'CORREGIR_ARQUEO'
  | 'CONFIRM_CIERRE'
  | 'CORREGIR_CIERRE';

/**
 * Matriz de permisos de evidencia. RECEPCION opera (ver/confirmar/corregir)
 * solo estos dos procedimientos y nunca aparece en la matriz financiera.
 * La corrección de RECEPCION se limita a sus propios registros (guard de
 * propiedad en el servicio `corregir`).
 */
export const EVIDENCE_RBAC_MATRIX: Record<EvidencePermissionAction, readonly RoleCode[]> = {
  VIEW_EVIDENCIA: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CONFIRM_ARQUEO: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CORREGIR_ARQUEO: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CONFIRM_CIERRE: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CORREGIR_CIERRE: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
};

export function hasEvidencePermission(
  roleCodes: readonly RoleCode[],
  action: EvidencePermissionAction
): boolean {
  // shortcut: DEV (inspección de desarrollo) ve y puede todo.
  if (roleCodes.includes('DEV')) return true;

  const allowed = EVIDENCE_RBAC_MATRIX[action];
  return roleCodes.some((code) => allowed.includes(code));
}
