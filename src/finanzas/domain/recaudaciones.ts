import { minorToMoney } from './closings';
import { toMinor } from './money';
import type { Money, UserId } from './types';

export type RecaudacionKind = 'RECAUDACION' | 'RENDICION';

export type Recaudacion = {
  id: string;
  accountId: string;
  effectiveDate: string;
  amount: Money;
  kind: RecaudacionKind;
  status: 'CONFIRMADO' | 'REVERTIDO';
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
};

/**
 * Split fijo 90/10: 90% es pasivo "a rendir" (municipalidad), 10% comisión (ingreso).
 * La suma de ambos es exactamente el total (sin perder centavos).
 */
export function splitRecaudacion(amount: Money): { payable: Money; commission: Money } {
  const total = toMinor(amount);
  const commission = total / 10n;
  const payable = total - commission;
  return {
    payable: minorToMoney(payable, amount.currency),
    commission: minorToMoney(commission, amount.currency),
  };
}

/** Saldo pendiente de rendir (minor): Σ 90% de recaudaciones − Σ rendiciones. */
export function pendingToRender(recaudaciones: Recaudacion[]): bigint {
  return recaudaciones.reduce((pending, r) => {
    if (r.status !== 'CONFIRMADO') return pending;
    const total = toMinor(r.amount);
    return r.kind === 'RECAUDACION' ? pending + (total - total / 10n) : pending - total;
  }, 0n);
}
