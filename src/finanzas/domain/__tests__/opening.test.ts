import { describe, expect, it } from 'vitest';
import { buildBalanceAdjustmentEntry, buildOpeningEntry } from '../opening';
import { toMinor } from '../money';

const ars = (amount: string) => ({ amount, currency: 'ARS' as const });

describe('buildOpeningEntry', () => {
  it('genera un asiento balanceado: debe por cuenta, haber por capital', () => {
    const plan = buildOpeningEntry(
      [
        { ledgerAccountId: '1.1.1', amount: ars('500.00') },
        { ledgerAccountId: '1.1.2', amount: ars('200.00') },
      ],
      '3.1',
      'ARS'
    );

    expect(plan.totalMinor).toBe(70000n);
    expect(plan.lines).toHaveLength(3);

    const debits = plan.lines.filter((l) => toMinor(l.debit) > 0n);
    const credits = plan.lines.filter((l) => toMinor(l.credit) > 0n);

    expect(debits.reduce((s, l) => s + toMinor(l.debit), 0n)).toBe(70000n);
    expect(credits).toHaveLength(1);
    expect(credits[0].ledgerAccountId).toBe('3.1');
    expect(toMinor(credits[0].credit)).toBe(70000n);
  });

  it('ignora los saldos en cero o negativos', () => {
    const plan = buildOpeningEntry(
      [
        { ledgerAccountId: '1.1.1', amount: ars('0.00') },
        { ledgerAccountId: '1.1.2', amount: ars('-50.00') },
        { ledgerAccountId: '1.1.3', amount: ars('100.00') },
      ],
      '3.1',
      'ARS'
    );

    expect(plan.totalMinor).toBe(10000n);
    expect(plan.lines).toHaveLength(2);
  });

  it('sin saldos positivos no genera asiento', () => {
    const plan = buildOpeningEntry(
      [{ ledgerAccountId: '1.1.1', amount: ars('0.00') }],
      '3.1',
      'ARS'
    );

    expect(plan.totalMinor).toBe(0n);
    expect(plan.lines).toHaveLength(0);
  });
});

describe('buildBalanceAdjustmentEntry', () => {
  it('IN: debe la cuenta y haber el capital, balanceado', () => {
    const lines = buildBalanceAdjustmentEntry('1.1.1', 'IN', ars('500.00'), '3.1');

    expect(lines).toHaveLength(2);
    expect(lines[0].ledgerAccountId).toBe('1.1.1');
    expect(toMinor(lines[0].debit)).toBe(50000n);
    expect(toMinor(lines[0].credit)).toBe(0n);
    expect(lines[1].ledgerAccountId).toBe('3.1');
    expect(toMinor(lines[1].debit)).toBe(0n);
    expect(toMinor(lines[1].credit)).toBe(50000n);
  });

  it('OUT: haber la cuenta y debe el capital, balanceado', () => {
    const lines = buildBalanceAdjustmentEntry('1.1.1', 'OUT', ars('200.00'), '3.1');

    expect(lines).toHaveLength(2);
    expect(lines[0].ledgerAccountId).toBe('1.1.1');
    expect(toMinor(lines[0].credit)).toBe(20000n);
    expect(toMinor(lines[0].debit)).toBe(0n);
    expect(lines[1].ledgerAccountId).toBe('3.1');
    expect(toMinor(lines[1].credit)).toBe(0n);
    expect(toMinor(lines[1].debit)).toBe(20000n);
  });
});
