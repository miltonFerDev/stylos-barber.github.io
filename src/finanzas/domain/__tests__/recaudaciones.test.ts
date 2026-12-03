import { describe, expect, it } from 'vitest';
import { pendingToRender, splitRecaudacion, type Recaudacion } from '../recaudaciones';
import type { UserId } from '../types';

const userId = 'user-1' as UserId;

function recaudacion(amount: string, kind: 'RECAUDACION' | 'RENDICION' = 'RECAUDACION'): Recaudacion {
  return {
    id: `r-${amount}-${kind}`,
    accountId: 'acc-1',
    effectiveDate: '2026-12-03',
    amount: { amount, currency: 'ARS' },
    kind,
    status: 'CONFIRMADO',
    idempotencyKey: `k-${amount}-${kind}`,
    createdBy: userId,
    createdAt: '2026-12-03T12:00:00.000Z',
  };
}

describe('splitRecaudacion', () => {
  it('reparte 90% a rendir y 10% comisión', () => {
    const { payable, commission } = splitRecaudacion({ amount: '10000.00', currency: 'ARS' });
    expect(payable.amount).toBe('9000.00');
    expect(commission.amount).toBe('1000.00');
  });

  it('no pierde centavos con montos impares', () => {
    const { payable, commission } = splitRecaudacion({ amount: '10001.00', currency: 'ARS' });
    expect(Number(payable.amount) + Number(commission.amount)).toBe(10001);
  });
});

describe('pendingToRender', () => {
  it('acumula el 90% de las recaudaciones', () => {
    expect(pendingToRender([recaudacion('10000.00')])).toBe(900000n);
  });

  it('resta las rendiciones', () => {
    expect(pendingToRender([recaudacion('10000.00'), recaudacion('9000.00', 'RENDICION')])).toBe(0n);
  });

  it('ignora los revertidos', () => {
    expect(pendingToRender([{ ...recaudacion('10000.00'), status: 'REVERTIDO' }])).toBe(0n);
  });
});
