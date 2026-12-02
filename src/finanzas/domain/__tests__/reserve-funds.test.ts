import { describe, expect, it } from 'vitest';
import { activeReservedByAccount, fundBalance } from '../reserve-funds';
import type { ReserveFund, ReserveFundMovement } from '../reserve-funds';

const userId = 'u1' as never;

function movement(
  id: string,
  fundId: string,
  direction: 'IN' | 'OUT',
  amount: string,
  sourceDocumentType = 'manual',
  sourceDocumentId: string | null = null
): ReserveFundMovement {
  return {
    id,
    fundId,
    effectiveDate: '2026-12-01',
    amount: { amount, currency: 'ARS' },
    direction,
    sourceDocumentType,
    sourceDocumentId,
    idempotencyKey: `k-${id}`,
    createdBy: userId,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

function fund(id: string, accountId: string, status: 'ACTIVO' | 'ANULADO' = 'ACTIVO'): ReserveFund {
  return {
    id,
    accountId,
    name: `Fondo ${id}`,
    currency: 'ARS',
    status,
    createdBy: userId,
    createdAt: '2026-12-01T00:00:00.000Z',
  };
}

describe('fundBalance', () => {
  it('suma IN y resta OUT', () => {
    const movements = [
      movement('m1', 'f1', 'IN', '1000.00'),
      movement('m2', 'f1', 'IN', '500.00'),
      movement('m3', 'f1', 'OUT', '300.00'),
    ];
    expect(fundBalance(movements)).toBe(120000n);
  });

  it('devuelve 0 sin movimientos', () => {
    expect(fundBalance([])).toBe(0n);
  });
});

describe('activeReservedByAccount', () => {
  it('agrupa saldos positivos por cuenta y excluye anulados', () => {
    const funds = [fund('f1', 'acc-a'), fund('f2', 'acc-a'), fund('f3', 'acc-b', 'ANULADO')];
    const movements = [
      movement('m1', 'f1', 'IN', '100.00'),
      movement('m2', 'f2', 'IN', '250.00'),
      movement('m3', 'f3', 'IN', '999.00'), // anulado: no cuenta
    ];
    const reserved = activeReservedByAccount(funds, movements);
    expect(reserved.get('acc-a')).toBe(35000n);
    expect(reserved.has('acc-b')).toBe(false);
  });

  it('ignora fondos con saldo negativo (no libera disponible)', () => {
    const funds = [fund('f1', 'acc-a')];
    const movements = [movement('m1', 'f1', 'OUT', '50.00')];
    const reserved = activeReservedByAccount(funds, movements);
    expect(reserved.has('acc-a')).toBe(false);
  });
});
