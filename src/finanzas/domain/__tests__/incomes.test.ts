import { describe, expect, it } from 'vitest';
import { distributionsMatchIncome, splitIibb, totalIncomeMinor } from '../incomes';
import type { Money } from '../types';

describe('totalIncomeMinor', () => {
  it('suma servicios y productos en unidades menores', () => {
    expect(totalIncomeMinor({ amount: '80.00', currency: 'ARS' }, { amount: '20.00', currency: 'ARS' })).toBe(10000n);
  });
});

describe('distributionsMatchIncome', () => {
  const zero: Money = { amount: '0.00', currency: 'ARS' };

  it('coincide cuando la suma de distribuciones iguala el ingreso', () => {
    expect(
      distributionsMatchIncome(
        [{ amount: '60.00', currency: 'ARS' }, { amount: '40.00', currency: 'ARS' }],
        { amount: '80.00', currency: 'ARS' },
        { amount: '20.00', currency: 'ARS' },
        zero
      )
    ).toBe(true);
  });

  it('no coincide cuando la suma difiere del ingreso', () => {
    expect(
      distributionsMatchIncome(
        [{ amount: '90.00', currency: 'ARS' }],
        { amount: '80.00', currency: 'ARS' },
        { amount: '20.00', currency: 'ARS' },
        zero
      )
    ).toBe(false);
  });

  it('coincide cuando distribuciones + tarjeta igualan el ingreso', () => {
    expect(
      distributionsMatchIncome(
        [{ amount: '60.00', currency: 'ARS' }],
        { amount: '100.00', currency: 'ARS' },
        { amount: '0.00', currency: 'ARS' },
        { amount: '40.00', currency: 'ARS' }
      )
    ).toBe(true);
  });

  it('no coincide si la tarjeta no completa el faltante', () => {
    expect(
      distributionsMatchIncome(
        [{ amount: '60.00', currency: 'ARS' }],
        { amount: '100.00', currency: 'ARS' },
        { amount: '0.00', currency: 'ARS' },
        { amount: '30.00', currency: 'ARS' }
      )
    ).toBe(false);
  });
});

describe('splitIibb', () => {
  const cien: Money = { amount: '100.00', currency: 'ARS' };

  it('retiene 2,5% (250 bps) y el neto completa el total', () => {
    const { net, retention } = splitIibb(cien, 250);
    expect(net.amount).toBe('97.50');
    expect(retention.amount).toBe('2.50');
  });

  it('el neto más la retención es exactamente el total (sin perder centavos)', () => {
    const odd: Money = { amount: '19.00', currency: 'ARS' };
    const { net, retention } = splitIibb(odd, 250);
    expect(Number(net.amount) + Number(retention.amount)).toBe(19.0);
  });
});
