import { moneyToMinorUnits } from './money';
import type { Currency, Money, UserId } from './types';

export type ReserveFundStatus = 'ACTIVO' | 'ANULADO';
export type ReserveFundMovementDirection = 'IN' | 'OUT';

export type ReserveFund = {
  id: string;
  accountId: string;
  name: string;
  currency: Currency;
  status: ReserveFundStatus;
  createdBy: UserId;
  createdAt: string;
};

export type ReserveFundMovement = {
  id: string;
  fundId: string;
  effectiveDate: string;
  amount: Money;
  direction: ReserveFundMovementDirection;
  sourceDocumentType: string;
  sourceDocumentId: string | null;
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
};

const CURRENCIES: Currency[] = ['ARS', 'USD'];

export function isValidFundCurrency(currency: Currency): boolean {
  return CURRENCIES.includes(currency);
}

/**
 * Saldo del fondo en centavos (minor units): Σ IN − Σ OUT.
 * Los movimientos del fondo no son contables; solo afectan el "disponible".
 */
export function fundBalance(movements: ReserveFundMovement[]): bigint {
  return movements.reduce((net, movement) => {
    const parsed = moneyToMinorUnits(movement.amount);
    const value = parsed.ok ? parsed.value : 0n;
    return movement.direction === 'IN' ? net + value : net - value;
  }, 0n);
}

/**
 * Mapa accountId -> importe apartado (minor units) de sus fondos ACTIVO.
 * Solo cuenta saldos positivos; un fondo "en negativo" no libera disponible.
 */
export function activeReservedByAccount(
  funds: ReserveFund[],
  movements: ReserveFundMovement[]
): Map<string, bigint> {
  const activeIds = new Set(funds.filter((f) => f.status === 'ACTIVO').map((f) => f.id));
  const byFund = new Map<string, ReserveFundMovement[]>();
  for (const movement of movements) {
    if (!activeIds.has(movement.fundId)) continue;
    const list = byFund.get(movement.fundId) ?? [];
    list.push(movement);
    byFund.set(movement.fundId, list);
  }

  const byAccount = new Map<string, bigint>();
  for (const fund of funds) {
    if (fund.status !== 'ACTIVO') continue;
    const balance = fundBalance(byFund.get(fund.id) ?? []);
    if (balance <= 0n) continue;
    byAccount.set(fund.accountId, (byAccount.get(fund.accountId) ?? 0n) + balance);
  }
  return byAccount;
}
