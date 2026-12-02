import { describe, expect, it } from 'vitest';
import { ReserveFundsService } from '../reserve-funds-service';
import type { ReserveFund, ReserveFundMovement } from '../../domain/reserve-funds';
import type { CommandContext, Result } from '../../domain/types';

const userId = 'u1' as never;

function ctx(key = 'idem-1'): CommandContext {
  return { actorUserId: userId, idempotencyKey: key, now: '2026-12-01T00:00:00.000Z' };
}

function account(id = 'acc-1') {
  return {
    id,
    entityType: 'ACCOUNT' as const,
    name: 'Mercado Pago',
    kind: 'BILLETERA' as const,
    ownership: 'PROPIA' as const,
    financialInstitution: null,
    currency: 'ARS' as const,
    ledgerAccountId: '1.1.3',
    isAvailable: true,
    isReconcilable: true,
    validFrom: '2026-01-01',
    validTo: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    createdBy: userId,
  };
}

function makeService() {
  const funds: ReserveFund[] = [];
  const movements: ReserveFundMovement[] = [];
  let idSeq = 0;

  const service = new ReserveFundsService({
    funds: {
      async findById(id) {
        return funds.find((f) => f.id === id) ?? null;
      },
      async findAll() {
        return [...funds];
      },
      async save(fund) {
        funds.push(fund);
        return fund;
      },
      async update(fund) {
        const i = funds.findIndex((f) => f.id === fund.id);
        if (i >= 0) funds[i] = fund;
        return fund;
      },
    },
    movements: {
      async findByFund(fundId) {
        return movements.filter((m) => m.fundId === fundId);
      },
      async findAll() {
        return [...movements];
      },
      async findByFundIdempotencyKey(key) {
        return movements.find((m) => m.idempotencyKey === key) ?? null;
      },
      async save(m) {
        movements.push(m);
        return m;
      },
    },
    masters: {
      async findById(_type: string, id: string) {
        return account(id);
      },
      async findAll() {
        return [account()];
      },
    } as never,
    authorize: async () => ({ ok: true as const, value: undefined }),
    audit: { async record() {} },
    createId: () => `id-${++idSeq}`,
  });

  return { service, funds, movements };
}

describe('ReserveFundsService', () => {
  it('crea un fondo ACTIVO en una cuenta propia', async () => {
    const { service, funds } = makeService();
    const result = await service.createFund(ctx(), { name: 'Sueldos', accountId: 'acc-1', currency: 'ARS' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('ACTIVO');
    expect(result.value.accountId).toBe('acc-1');
    expect(funds).toHaveLength(1);
  });

  it('ingresa y extrae del fondo respetando el saldo', async () => {
    const { service } = makeService();
    const created = await service.createFund(ctx('c1'), { name: 'Sueldos', accountId: 'acc-1', currency: 'ARS' });
    if (!created.ok) throw new Error('crear fallo');
    const fundId = created.value.id;

    const deposit = await service.deposit(ctx('d1'), {
      fundId,
      amount: { amount: '1000.00', currency: 'ARS' },
      effectiveDate: '2026-12-01',
    });
    expect(deposit.ok).toBe(true);

    const withdraw = await service.withdraw(ctx('w1'), {
      fundId,
      amount: { amount: '300.00', currency: 'ARS' },
      effectiveDate: '2026-12-02',
    });
    expect(withdraw.ok).toBe(true);
  });

  it('rechaza extraer mas del saldo', async () => {
    const { service } = makeService();
    const created = await service.createFund(ctx('c1'), { name: 'Sueldos', accountId: 'acc-1', currency: 'ARS' });
    if (!created.ok) throw new Error('crear fallo');

    const result: Result<ReserveFund> = await service.withdraw(ctx('w1'), {
      fundId: created.value.id,
      amount: { amount: '50.00', currency: 'ARS' },
      effectiveDate: '2026-12-01',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INSUFFICIENT_FUNDS');
  });

  it('no anula un fondo con saldo distinto de cero', async () => {
    const { service } = makeService();
    const created = await service.createFund(ctx('c1'), { name: 'Sueldos', accountId: 'acc-1', currency: 'ARS' });
    if (!created.ok) throw new Error('crear fallo');
    await service.deposit(ctx('d1'), {
      fundId: created.value.id,
      amount: { amount: '100.00', currency: 'ARS' },
      effectiveDate: '2026-12-01',
    });

    const annul = await service.annul(ctx('a1'), { fundId: created.value.id });
    expect(annul.ok).toBe(false);
    if (!annul.ok) expect(annul.error.code).toBe('FUND_NOT_EMPTY');
  });

  it('es idempotente: reintentar el mismo movimiento no duplica', async () => {
    const { service, movements } = makeService();
    const created = await service.createFund(ctx('c1'), { name: 'Sueldos', accountId: 'acc-1', currency: 'ARS' });
    if (!created.ok) throw new Error('crear fallo');

    await service.deposit(ctx('d1'), {
      fundId: created.value.id,
      amount: { amount: '100.00', currency: 'ARS' },
      effectiveDate: '2026-12-01',
    });
    const retry = await service.deposit(ctx('d1'), {
      fundId: created.value.id,
      amount: { amount: '100.00', currency: 'ARS' },
      effectiveDate: '2026-12-01',
    });
    expect(retry.ok).toBe(true);
    expect(movements).toHaveLength(1);
  });
});
