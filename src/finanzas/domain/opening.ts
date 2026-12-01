import { minorToMoney } from './closings';
import type { JournalLineDraft } from './journal';
import { toMinor } from './money';
import type { Currency, Money } from './types';

export type OpeningLineInput = {
  ledgerAccountId: string;
  amount: Money;
};

export type OpeningEntryPlan = {
  lines: JournalLineDraft[];
  totalMinor: bigint;
};

/**
 * Construye el asiento de apertura balanceado: debe por cada cuenta activa
 * (saldo inicial > 0) y haber por el total acreditado a la cuenta de capital.
 * Los saldos <= 0 no generan línea. Si el total es 0, no hay asiento.
 */
export function buildOpeningEntry(
  inputs: OpeningLineInput[],
  capitalLedgerAccountId: string,
  currency: Currency
): OpeningEntryPlan {
  const active = inputs.filter((i) => toMinor(i.amount) > 0n);
  const totalMinor = active.reduce((sum, i) => sum + toMinor(i.amount), 0n);
  const zero: Money = { amount: '0.00', currency };

  const lines: JournalLineDraft[] = active.map((i) => ({
    ledgerAccountId: i.ledgerAccountId,
    debit: i.amount,
    credit: zero,
  }));

  if (totalMinor > 0n) {
    lines.push({
      ledgerAccountId: capitalLedgerAccountId,
      debit: zero,
      credit: minorToMoney(totalMinor, currency),
    });
  }

  return { lines, totalMinor };
}
