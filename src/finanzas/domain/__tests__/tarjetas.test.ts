import { describe, expect, it } from 'vitest';
import { pendingToLiquidate, type Tarjeta } from '../tarjetas';
import type { UserId } from '../types';

const userId = 'user-1' as UserId;

function tarjeta(amount: string, kind: 'VENTA' | 'LIQUIDACION' = 'VENTA'): Tarjeta {
  return {
    id: `t-${amount}-${kind}`,
    kind,
    accountId: kind === 'LIQUIDACION' ? 'acc-1' : null,
    resultLineCode: kind === 'VENTA' ? 'servicios' : null,
    effectiveDate: '2026-12-03',
    amount: { amount, currency: 'ARS' },
    status: 'CONFIRMADO',
    idempotencyKey: `k-${amount}-${kind}`,
    createdBy: userId,
    createdAt: '2026-12-03T12:00:00.000Z',
  };
}

describe('pendingToLiquidate', () => {
  it('acumula las ventas', () => {
    expect(pendingToLiquidate([tarjeta('10000.00')])).toBe(1000000n);
  });

  it('resta las liquidaciones', () => {
    expect(pendingToLiquidate([tarjeta('10000.00'), tarjeta('10000.00', 'LIQUIDACION')])).toBe(0n);
  });

  it('ignora los revertidos', () => {
    expect(pendingToLiquidate([{ ...tarjeta('10000.00'), status: 'REVERTIDO' }])).toBe(0n);
  });
});
