import { describe, expect, it } from 'vitest';
import { TarjetasService, type TarjetaRepository } from '../tarjetas-service';
import { JournalService, type AccountingPeriodRepository, type JournalEntryRepository } from '../journal-service';
import type { Master, MasterRepository } from '../master-data-service';
import type { AccountMovementRepository, AccountMovement } from '../../domain/account-movements';
import type { Tarjeta } from '../../domain/tarjetas';
import type { JournalEntry } from '../../domain/journal';
import type { AccountingPeriod } from '../../domain/periods';
import type { CommandContext, UserId } from '../../domain/types';

const userId = 'user-1' as UserId;
const ctx: CommandContext = { actorUserId: userId, idempotencyKey: 'tar-1', now: '2026-12-03T12:00:00.000Z' };

const openPeriod: AccountingPeriod = { id: 'p1', code: '2026-12', startsOn: '2026-12-01', endsOn: '2026-12-31', status: 'ABIERTO' };

const account: Master = {
  id: 'acc-1',
  entityType: 'ACCOUNT',
  name: 'BaPro',
  kind: 'BANCO',
  ownership: 'PROPIA',
  financialInstitution: 'Banco Provincia',
  currency: 'ARS',
  ledgerAccountId: '1.1.2',
  isAvailable: true,
  isReconcilable: true,
  validFrom: '2026-01-01',
  validTo: null,
  createdAt: ctx.now,
  createdBy: userId,
};

function venta(amount: string): Tarjeta {
  return {
    id: 't-venta-1',
    kind: 'VENTA',
    accountId: null,
    effectiveDate: '2026-12-03',
    amount: { amount, currency: 'ARS' },
    status: 'CONFIRMADO',
    idempotencyKey: `inc:card`,
    createdBy: userId,
    createdAt: ctx.now,
  };
}

function createService(seed: Tarjeta[] = []) {
  const saved: Tarjeta[] = [...seed];
  const savedMovements: AccountMovement[] = [];
  const savedEntries: JournalEntry[] = [];

  const tarjetas: TarjetaRepository = {
    async findAll() {
      return saved;
    },
    async findByIdempotencyKey(key) {
      return saved.find((t) => t.idempotencyKey === key) ?? null;
    },
    async save(t) {
      saved.push(t);
      return t;
    },
    async markReverted(id) {
      const t = saved.find((x) => x.id === id);
      if (t) t.status = 'REVERTIDO';
    },
  };

  const masters: MasterRepository = {
    async findById() {
      return account;
    },
    async findByCode() {
      return null;
    },
    async findAll() {
      return [account];
    },
    async save(m) {
      return m;
    },
  };

  const movements: AccountMovementRepository = {
    async findByAccount() {
      return [];
    },
    async findByAccountIds() {
      return [];
    },
    async findBySourceDocument() {
      return [];
    },
    async save(m) {
      savedMovements.push(m);
      return m;
    },
  };

  const periods: AccountingPeriodRepository = {
    async findById() {
      return openPeriod;
    },
    async findAll() {
      return [openPeriod];
    },
  };

  const entriesRepo: JournalEntryRepository = {
    async findByIdempotencyKey() {
      return null;
    },
    async findById() {
      return null;
    },
    async findReversalForEntry() {
      return null;
    },
    async findBySourceDocument() {
      return null;
    },
    async save(e) {
      savedEntries.push(e);
      return e;
    },
    async markReversed() {},
  };

  const journal = new JournalService({ periods, entries: entriesRepo, audit: { record: async () => {} }, createId: () => 'id' });

  const service = new TarjetasService({
    tarjetas,
    movements,
    masters,
    periods,
    journal,
    authorize: async () => ({ ok: true, value: undefined }),
    audit: { record: async () => {} },
    createId: () => 'id',
    tarjetasLedgerAccountId: '1.4',
    tarjetaLiquidacionAccountId: 'acc-1',
  });

  return { service, saved, savedMovements, savedEntries };
}

describe('TarjetasService.pendingToLiquidate', () => {
  it('suma ventas y resta liquidaciones', async () => {
    const { service } = createService([venta('19000.00')]);
    const pending = await service.pendingToLiquidate();
    expect(pending.amount).toBe('19000.00');
  });
});

describe('TarjetasService.registerLiquidacion', () => {
  it('entra la plata al banco y no deja liquidar de más', async () => {
    const { service, savedMovements, savedEntries } = createService([venta('19000.00')]);

    const over = await service.registerLiquidacion({ ...ctx, idempotencyKey: 'tar-2' }, {
      amount: { amount: '20000.00', currency: 'ARS' },
      effectiveDate: '2026-12-05',
      periodId: 'p1',
    });
    expect(over.ok).toBe(false);

    const ok = await service.registerLiquidacion({ ...ctx, idempotencyKey: 'tar-3' }, {
      amount: { amount: '19000.00', currency: 'ARS' },
      effectiveDate: '2026-12-05',
      periodId: 'p1',
    });
    expect(ok.ok).toBe(true);

    const entry = savedEntries.find((e) => e.sourceDocumentType === 'tarjeta_liquidacion')!;
    expect(entry.lines[0].ledgerAccountId).toBe('1.1.2');
    expect(entry.lines[0].debit.amount).toBe('19000.00');
    expect(entry.lines[1].ledgerAccountId).toBe('1.4');
    expect(entry.lines[1].credit.amount).toBe('19000.00');

    expect(savedMovements[0].direction).toBe('IN');
  });
});
