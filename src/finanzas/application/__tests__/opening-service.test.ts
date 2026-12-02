import { describe, expect, it } from 'vitest';
import { OpeningService } from '../opening-service';
import type { Account } from '../../domain/accounts';
import type { AccountMovement } from '../../domain/account-movements';
import type { JournalEntry } from '../../domain/journal';
import type { AccountingPeriodRepository, JournalService } from '../journal-service';
import type { MasterRepository } from '../master-data-service';
import type { Authorizer } from '../permission-service';
import type { CommandContext, UserId } from '../../domain/types';

const userId = 'user-1' as UserId;
const ctx: CommandContext = { actorUserId: userId, idempotencyKey: 'opening-1', now: '2026-12-01T12:00:00.000Z' };

function makeAccount(id: string, ledgerAccountId = '1.1.1'): Account {
  return {
    id,
    entityType: 'ACCOUNT',
    name: `Cuenta ${id}`,
    kind: 'EFECTIVO',
    ownership: 'PROPIA',
    financialInstitution: null,
    currency: 'ARS',
    ledgerAccountId,
    isAvailable: true,
    isReconcilable: true,
    validFrom: '2026-01-01',
    validTo: null,
    createdAt: ctx.now,
    createdBy: userId,
  };
}

function createService(options: { authorize?: Authorizer } = {}) {
  const accounts: Account[] = [makeAccount('acc-1', '1.1.1'), makeAccount('acc-2', '1.1.2')];

  const masters: MasterRepository = {
    async findById(_type, id) {
      return accounts.find((a) => a.id === id) ?? null;
    },
    async findByCode() {
      return null;
    },
    async findAll() {
      return accounts;
    },
    async save(m) {
      return m;
    },
  };

  const savedMovements: AccountMovement[] = [];
  const movements = {
    async findByAccount() {
      return [];
    },
    async findByAccountIds() {
      return [];
    },
    async findBySourceDocument() {
      return [];
    },
    async save(m: AccountMovement) {
      savedMovements.push(m);
      return m;
    },
  };

  const period = { id: 'p1', code: '2026-12', startsOn: '2026-12-01', endsOn: '2026-12-31', status: 'ABIERTO' as const };
  const periods: AccountingPeriodRepository = {
    async findById(id) {
      return id === 'p1' ? period : null;
    },
    async findAll() {
      return [period];
    },
  };

  let postedEntries = 0;
  const journal: Pick<JournalService, 'postEntry'> = {
    async postEntry(_c, cmd) {
      postedEntries += 1;
      const entry: JournalEntry = {
        id: `entry-${postedEntries}`,
        periodId: cmd.periodId,
        entryDate: cmd.entryDate,
        postingDate: ctx.now,
        status: 'CONFIRMADO',
        sourceDocumentType: cmd.sourceDocumentType,
        sourceDocumentId: cmd.sourceDocumentId,
        idempotencyKey: 'opening-1',
        createdBy: userId,
        createdAt: ctx.now,
        description: cmd.description,
        lines: cmd.lines,
      };
      return { ok: true, value: entry };
    },
  };

  let initialized = false;
  const authorize: Authorizer = options.authorize ?? (async () => ({ ok: true, value: undefined }));

  const auditEvents: { action: string; entityId: string }[] = [];
  const audit = {
    async record(e: { action: string; entityId: string }) {
      auditEvents.push(e);
    },
  };

  const service = new OpeningService({
    masters,
    movements,
    periods,
    journal,
    authorize,
    createId: () => `id-${Math.random()}`,
    capitalLedgerAccountId: '3.1',
    markInitialized: async () => {
      initialized = true;
    },
    audit,
  });

  return { service, savedMovements, isInitialized: () => initialized, postedEntries: () => postedEntries, auditEvents };
}

describe('OpeningService.registerOpeningBalances', () => {
  it('postea asiento balanceado + movimientos IN y marca inicializada', async () => {
    const { service, savedMovements, isInitialized, postedEntries } = createService();

    const result = await service.registerOpeningBalances(ctx, {
      openingDate: '2026-12-01',
      periodId: 'p1',
      balances: [
        { accountId: 'acc-1', amount: { amount: '500.00', currency: 'ARS' } },
        { accountId: 'acc-2', amount: { amount: '0', currency: 'ARS' } },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.totalMinor).toBe(50000n);
    expect(postedEntries()).toBe(1);
    expect(savedMovements).toHaveLength(1); // acc-2 en 0 no genera movimiento
    expect(savedMovements[0].accountId).toBe('acc-1');
    expect(savedMovements[0].direction).toBe('IN');
    expect(savedMovements[0].sourceDocumentType).toBe('opening_balance');
    expect(isInitialized()).toBe(true);
  });

  it('con todo en cero no postea asiento pero marca inicializada', async () => {
    const { service, postedEntries, isInitialized } = createService();

    const result = await service.registerOpeningBalances(ctx, {
      openingDate: '2026-12-01',
      periodId: 'p1',
      balances: [{ accountId: 'acc-1', amount: { amount: '0', currency: 'ARS' } }],
    });

    expect(result.ok).toBe(true);
    expect(postedEntries()).toBe(0);
    expect(isInitialized()).toBe(true);
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.registerOpeningBalances(ctx, {
      openingDate: '2026-12-01',
      periodId: 'p1',
      balances: [],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});

describe('OpeningService.adjustBalance', () => {
  it('suma: postea asiento + movimiento IN y registra auditoría', async () => {
    const { service, savedMovements, postedEntries, auditEvents } = createService();

    const result = await service.adjustBalance(ctx, {
      accountId: 'acc-1',
      amount: { amount: '500.00', currency: 'ARS' },
      direction: 'IN',
      effectiveDate: '2026-12-01',
      periodId: 'p1',
      reason: 'Saldo inicial mal cargado',
    });

    expect(result.ok).toBe(true);
    expect(postedEntries()).toBe(1);
    expect(savedMovements).toHaveLength(1);
    expect(savedMovements[0].accountId).toBe('acc-1');
    expect(savedMovements[0].direction).toBe('IN');
    expect(savedMovements[0].sourceDocumentType).toBe('balance_adjustment');
    expect(auditEvents.some((e) => e.action === 'BALANCE_ADJUSTED' && e.entityId === 'acc-1')).toBe(true);
  });

  it('resta: genera movimiento OUT', async () => {
    const { service, savedMovements } = createService();

    const result = await service.adjustBalance(ctx, {
      accountId: 'acc-1',
      amount: { amount: '200.00', currency: 'ARS' },
      direction: 'OUT',
      effectiveDate: '2026-12-01',
      periodId: 'p1',
      reason: 'Corrección',
    });

    expect(result.ok).toBe(true);
    expect(savedMovements[0].direction).toBe('OUT');
  });

  it('rechaza sin motivo', async () => {
    const { service } = createService();

    const result = await service.adjustBalance(ctx, {
      accountId: 'acc-1',
      amount: { amount: '500.00', currency: 'ARS' },
      direction: 'IN',
      effectiveDate: '2026-12-01',
      periodId: 'p1',
      reason: '',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('MISSING_REASON');
  });
});
