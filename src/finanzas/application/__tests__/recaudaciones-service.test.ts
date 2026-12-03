import { describe, expect, it } from 'vitest';
import { RecaudacionesService, type RecaudacionRepository } from '../recaudaciones-service';
import { JournalService, type AccountingPeriodRepository, type JournalEntryRepository } from '../journal-service';
import type { Master, MasterRepository } from '../master-data-service';
import type { AccountMovementRepository, AccountMovement } from '../../domain/account-movements';
import type { Recaudacion } from '../../domain/recaudaciones';
import type { JournalEntry } from '../../domain/journal';
import type { AccountingPeriod } from '../../domain/periods';
import type { Authorizer } from '../permission-service';
import type { CommandContext, UserId } from '../../domain/types';

const userId = 'user-1' as UserId;
const ctx: CommandContext = { actorUserId: userId, idempotencyKey: 'rec-1', now: '2026-12-03T12:00:00.000Z' };

const openPeriod: AccountingPeriod = { id: 'p1', code: '2026-12', startsOn: '2026-12-01', endsOn: '2026-12-31', status: 'ABIERTO' };

const account: Master = {
  id: 'acc-1',
  entityType: 'ACCOUNT',
  name: 'Efectivo',
  kind: 'EFECTIVO',
  ownership: 'PROPIA',
  financialInstitution: null,
  currency: 'ARS',
  ledgerAccountId: '1.1.1',
  isAvailable: true,
  isReconcilable: true,
  validFrom: '2026-01-01',
  validTo: null,
  createdAt: ctx.now,
  createdBy: userId,
};

function createService() {
  const saved: Recaudacion[] = [];
  const savedMovements: AccountMovement[] = [];
  const savedEntries: JournalEntry[] = [];

  const recaudaciones: RecaudacionRepository = {
    async findAll() {
      return saved;
    },
    async findByIdempotencyKey(key) {
      return saved.find((r) => r.idempotencyKey === key) ?? null;
    },
    async save(r) {
      saved.push(r);
      return r;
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

  const service = new RecaudacionesService({
    recaudaciones,
    movements,
    masters,
    periods,
    journal,
    authorize: async () => ({ ok: true, value: undefined }),
    audit: { record: async () => {} },
    createId: () => 'id',
    recaudacionLedgerAccounts: { payable: '2.4', commission: '4.4' },
  });

  return { service, saved, savedMovements, savedEntries };
}

describe('RecaudacionesService.registerRecaudacion', () => {
  it('postea Debe cuenta / Haber a rendir 90% / Haber comisión 10%', async () => {
    const { service, savedMovements, savedEntries } = createService();

    const result = await service.registerRecaudacion(ctx, {
      accountId: 'acc-1',
      amount: { amount: '10000.00', currency: 'ARS' },
      effectiveDate: '2026-12-03',
      periodId: 'p1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.kind).toBe('RECAUDACION');

    const entry = savedEntries.find((e) => e.sourceDocumentType === 'recaudacion')!;
    expect(entry.lines).toHaveLength(3);
    expect(entry.lines[0].ledgerAccountId).toBe('1.1.1');
    expect(entry.lines[0].debit.amount).toBe('10000.00');
    expect(entry.lines[1].ledgerAccountId).toBe('2.4');
    expect(entry.lines[1].credit.amount).toBe('9000.00');
    expect(entry.lines[2].ledgerAccountId).toBe('4.4');
    expect(entry.lines[2].credit.amount).toBe('1000.00');

    expect(savedMovements[0].direction).toBe('IN');
    expect(savedMovements[0].amount.amount).toBe('10000.00');
  });
});

describe('RecaudacionesService.registerRendicion', () => {
  it('reduce el pendiente y no deja rendir de más', async () => {
    const { service } = createService();

    await service.registerRecaudacion(ctx, {
      accountId: 'acc-1',
      amount: { amount: '10000.00', currency: 'ARS' },
      effectiveDate: '2026-12-03',
      periodId: 'p1',
    });

    const over = await service.registerRendicion({ ...ctx, idempotencyKey: 'rec-2' }, {
      accountId: 'acc-1',
      amount: { amount: '9500.00', currency: 'ARS' },
      effectiveDate: '2026-12-03',
      periodId: 'p1',
    });
    expect(over.ok).toBe(false);

    const ok = await service.registerRendicion({ ...ctx, idempotencyKey: 'rec-3' }, {
      accountId: 'acc-1',
      amount: { amount: '9000.00', currency: 'ARS' },
      effectiveDate: '2026-12-03',
      periodId: 'p1',
    });
    expect(ok.ok).toBe(true);

    const pending = await service.pendingToRender();
    expect(pending.amount).toBe('0.00');
  });
});
