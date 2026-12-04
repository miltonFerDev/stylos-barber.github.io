import { minorToMoney } from './closings';
import { toMinor } from './money';
import type { Money, UserId } from './types';

export type IncomeStatus = 'BORRADOR' | 'CONFIRMADO' | 'ANULADO' | 'REVERTIDO';

export type IncomeRecord = {
  id: string;
  effectiveDate: string;
  serviceAmount: Money;
  productAmount: Money;
  status: IncomeStatus;
  periodId: string;
  adjustmentNote: string | null;
  idempotencyKey: string;
  source: 'REAL';
  createdBy: UserId;
  createdAt: string;
};

export type IncomeDistribution = {
  id: string;
  incomeRecordId: string;
  accountId: string;
  amount: Money;
};

export function totalIncomeMinor(serviceAmount: Money, productAmount: Money): bigint {
  return toMinor(serviceAmount) + toMinor(productAmount);
}

export function distributionsMatchIncome(
  distributions: Money[],
  serviceAmount: Money,
  productAmount: Money,
  cardAmount: Money
): boolean {
  const distributionsTotal = distributions.reduce((sum, amount) => sum + toMinor(amount), 0n);
  return distributionsTotal + toMinor(cardAmount) === totalIncomeMinor(serviceAmount, productAmount);
}

/**
 * Retención de Ingresos Brutos (IIBB) sobre Mercado Pago — régimen SIRCUPA.
 * `rateBps` en puntos básicos (250 = 2,5%). La retención es un activo/crédito
 * fiscal; el neto es lo que realmente acredita MP. `net + retention = amount` exacto.
 */
export function splitIibb(amount: Money, rateBps: number): { net: Money; retention: Money } {
  const total = toMinor(amount);
  const retention = (total * BigInt(rateBps)) / 10000n;
  const net = total - retention;
  return {
    net: minorToMoney(net, amount.currency),
    retention: minorToMoney(retention, amount.currency),
  };
}
