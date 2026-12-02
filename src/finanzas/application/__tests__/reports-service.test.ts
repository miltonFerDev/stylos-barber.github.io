import { describe, expect, it } from 'vitest';
import { ReportsService, type AuditQueryRepository, type JournalEntryQueryRepository } from '../reports-service';
import type { AccountMovement } from '../../domain/account-movements';
import type { Account } from '../../domain/accounts';
import type { AuditEvent } from '../../domain/audit';
import type { ResultLine } from '../../domain/categories';
import type { JournalEntry } from '../../domain/journal';
import type { Obligation } from '../../domain/obligations';
import type { PaymentApplication } from '../../domain/payments';
import type { IncomeRecord } from '../../domain/incomes';
import type { CommissionRecord } from '../../domain/commissions';
import type { DailyClosing } from '../../domain/closings';
import type { MasterRepository } from '../master-data-service';
import type { ObligationRepository } from '../obligations-service';
import type { PaymentApplicationRepository } from '../payments-service';
import type { IncomeRecordRepository } from '../incomes-service';
import type { CommissionRepository } from '../commissions-service';
import type { DailyClosingRepository } from '../closings-service';
import type { Authorizer } from '../permission-service';
import type { CommandContext, UserId } from '../../domain/types';

const userId = 'user-1' as UserId;
const ctx: CommandContext = {
  actorUserId: userId,
  idempotencyKey: 'report-1',
  now: '2026-10-13T12:00:00.000Z',
};

function makeAccount(id: string, ownership: Account['ownership'], isAvailable: boolean): Account {
  return {
    id,
    entityType: 'ACCOUNT',
    name: `Cuenta ${id}`,
    kind: 'EFECTIVO',
    ownership,
    financialInstitution: null,
    currency: 'ARS',
    ledgerAccountId: '1.1.1',
    isAvailable,
    isReconcilable: true,
    validFrom: '2026-01-01',
    validTo: null,
    createdAt: ctx.now,
    createdBy: userId,
  };
}

function makeMovement(accountId: string, amount: string, direction: AccountMovement['direction']): AccountMovement {
  return {
    id: `m-${accountId}-${amount}`,
    accountId,
    effectiveDate: '2026-10-10',
    amount: { amount, currency: 'ARS' },
    direction,
    sourceDocumentType: 'income_record',
    sourceDocumentId: 'inc-1',
    journalEntryId: 'entry-1',
    idempotencyKey: `m-${accountId}`,
    createdAt: ctx.now,
  };
}

function makeObligation(id: string, status: Obligation['status'], dueDate: string): Obligation {
  return {
    id,
    concept: `Obligacion ${id}`,
    personId: 'person-1',
    categoryId: 'cat-1',
    subcategoryId: null,
    resultLineId: 'rl-1',
    plannedAccountId: 'acc-1',
    estimatedAmount: { amount: '100.00', currency: 'ARS' },
    estimatedAmountVersion: 1,
    finalAmount: null,
    isEstimated: true,
    dueDate,
    expectedPaymentDate: null,
    priority: 'P2',
    status,
    periodId: 'period-1',
    recurrenceRuleId: null,
    source: 'REAL',
    createdBy: userId,
    createdAt: ctx.now,
    idempotencyKey: `ob-${id}`,
  };
}

function createService(options: { authorize?: Authorizer } = {}) {
  const accounts: Account[] = [
    makeAccount('acc-1', 'PROPIA', true),
    makeAccount('acc-ext', 'EXTERNA', true),
    makeAccount('acc-res', 'RESTRINGIDA', true),
  ];

  const movementsByAccount: Record<string, AccountMovement[]> = {
    'acc-1': [makeMovement('acc-1', '1000.00', 'IN')],
    'acc-ext': [makeMovement('acc-ext', '9999.00', 'IN')],
    'acc-res': [makeMovement('acc-res', '500.00', 'IN')],
  };

  const resultLines: ResultLine[] = [
    {
      id: 'rl-ing',
      entityType: 'RESULT_LINE',
      code: '4.1',
      name: 'Ingresos servicios',
      nature: 'INGRESO',
      order: 1,
      ledgerAccountId: '4.1',
      validFrom: '2026-01-01',
      validTo: null,
      createdAt: ctx.now,
      createdBy: userId,
    },
    {
      id: 'rl-gas',
      entityType: 'RESULT_LINE',
      code: '5.6',
      name: 'Insumos',
      nature: 'GASTO',
      order: 2,
      ledgerAccountId: '5.6',
      validFrom: '2026-01-01',
      validTo: null,
      createdAt: ctx.now,
      createdBy: userId,
    },
  ];

  const journalEntries: JournalEntry[] = [
    {
      id: 'entry-1',
      periodId: 'period-1',
      entryDate: '2026-10-01',
      postingDate: '2026-10-01T00:00:00.000Z',
      status: 'CONFIRMADO',
      sourceDocumentType: 'income_record',
      sourceDocumentId: 'inc-1',
      idempotencyKey: 'entry-1',
      createdBy: userId,
      createdAt: '2026-10-01T00:00:00.000Z',
      description: 'Ingreso diario',
      lines: [
        { ledgerAccountId: '1.1.1', debit: { amount: '100.00', currency: 'ARS' }, credit: { amount: '0.00', currency: 'ARS' } },
        { ledgerAccountId: '4.1', debit: { amount: '0.00', currency: 'ARS' }, credit: { amount: '100.00', currency: 'ARS' } },
      ],
    },
    {
      id: 'entry-2',
      periodId: 'period-1',
      entryDate: '2026-10-02',
      postingDate: '2026-10-02T00:00:00.000Z',
      status: 'CONFIRMADO',
      sourceDocumentType: 'income_record',
      sourceDocumentId: 'inc-2',
      idempotencyKey: 'entry-2',
      createdBy: userId,
      createdAt: '2026-10-02T00:00:00.000Z',
      description: 'Egreso',
      lines: [
        { ledgerAccountId: '5.6', debit: { amount: '30.00', currency: 'ARS' }, credit: { amount: '0.00', currency: 'ARS' } },
        { ledgerAccountId: '1.1.1', debit: { amount: '0.00', currency: 'ARS' }, credit: { amount: '30.00', currency: 'ARS' } },
      ],
    },
  ];

  const masters: MasterRepository = {
    async findById() {
      return null;
    },
    async findByCode() {
      return null;
    },
    async findAll(entityType) {
      if (entityType === 'ACCOUNT') return accounts;
      if (entityType === 'RESULT_LINE') return resultLines;
      return [];
    },
    async save(master) {
      return master;
    },
  };

  const movements = {
    async findByAccount(accountId: string) {
      return movementsByAccount[accountId] ?? [];
    },
    async findByAccountIds(accountIds: string[]) {
      return accountIds.flatMap((id) => movementsByAccount[id] ?? []);
    },
    async findBySourceDocument() {
      return [];
    },
    async save(movement: AccountMovement) {
      return movement;
    },
  };

  const obligations: Obligation[] = [
    makeObligation('ob-1', 'PENDIENTE', '2026-10-10'),
    makeObligation('ob-2', 'PROGRAMADA', '2026-10-20'),
    makeObligation('ob-3', 'PAGADA', '2026-10-05'),
  ];

  const obligationsRepo: ObligationRepository = {
    async findById(id) {
      return obligations.find((o) => o.id === id) ?? null;
    },
    async findAll() {
      return obligations;
    },
    async save(obligation) {
      return obligation;
    },
    async update(obligation) {
      return obligation;
    },
  };

  const auditEvents: AuditEvent[] = [
    {
      id: 'ev-1',
      entityType: 'obligation',
      entityId: 'ob-1',
      action: 'OBLIGATION_CREATED',
      actorUserId: userId,
      occurredAt: '2026-10-01T00:00:00.000Z',
      reason: null,
    },
  ];

  const auditHistory: AuditQueryRepository = {
    async findByEntity(entityType, entityId) {
      return auditEvents.filter((e) => e.entityType === entityType && e.entityId === entityId);
    },
    async findAll() {
      return auditEvents;
    },
  };

  const journalEntriesRepo: JournalEntryQueryRepository = {
    async findByPeriod(periodId) {
      return journalEntries.filter((e) => e.periodId === periodId);
    },
    async findAll() {
      return journalEntries;
    },
  };

  const applications: PaymentApplication[] = [
    {
      id: 'app-1',
      paymentId: 'pay-1',
      obligationId: 'ob-1',
      appliedAmount: { amount: '30.00', currency: 'ARS' },
    },
  ];

  const applicationsRepo: PaymentApplicationRepository = {
    async findAll() {
      return applications;
    },
    async findByObligation(obligationId) {
      return applications.filter((a) => a.obligationId === obligationId);
    },
    async findByPayment(paymentId) {
      return applications.filter((a) => a.paymentId === paymentId);
    },
    async markReversedByPayment() {},
    async save(application) {
      return application;
    },
  };

  const authorize: Authorizer = options.authorize ?? (async () => ({ ok: true, value: undefined }));

  const incomeRecords: IncomeRecord[] = [
    {
      id: 'inc-1',
      effectiveDate: '2026-10-13',
      serviceAmount: { amount: '100.00', currency: 'ARS' },
      productAmount: { amount: '50.00', currency: 'ARS' },
      status: 'CONFIRMADO',
      periodId: 'period-1',
      adjustmentNote: null,
      idempotencyKey: 'inc-1',
      source: 'REAL',
      createdBy: userId,
      createdAt: ctx.now,
    },
    {
      id: 'inc-2',
      effectiveDate: '2026-10-12',
      serviceAmount: { amount: '999.00', currency: 'ARS' },
      productAmount: { amount: '0.00', currency: 'ARS' },
      status: 'CONFIRMADO',
      periodId: 'period-1',
      adjustmentNote: null,
      idempotencyKey: 'inc-2',
      source: 'REAL',
      createdBy: userId,
      createdAt: ctx.now,
    },
    {
      id: 'inc-3',
      effectiveDate: '2026-10-13',
      serviceAmount: { amount: '200.00', currency: 'ARS' },
      productAmount: { amount: '0.00', currency: 'ARS' },
      status: 'REVERTIDO',
      periodId: 'period-1',
      adjustmentNote: null,
      idempotencyKey: 'inc-3',
      source: 'REAL',
      createdBy: userId,
      createdAt: ctx.now,
    },
  ];

  const incomeRepo: IncomeRecordRepository = {
    async findByIdempotencyKey() {
      return null;
    },
    async findById(id) {
      return incomeRecords.find((r) => r.id === id) ?? null;
    },
    async findAll() {
      return incomeRecords;
    },
    async save(record) {
      return record;
    },
    async update(record) {
      return record;
    },
  };

  const commissionRecords: CommissionRecord[] = [
    {
      id: 'c-1',
      barberId: 'b-1',
      effectiveDate: '2026-10-13',
      amount: { amount: '30.00', currency: 'ARS' },
      periodId: 'period-1',
      status: 'CONFIRMADO',
      idempotencyKey: 'c-1',
      createdBy: userId,
      createdAt: ctx.now,
    },
    {
      id: 'c-2',
      barberId: 'b-2',
      effectiveDate: '2026-10-13',
      amount: { amount: '100.00', currency: 'ARS' },
      periodId: 'period-1',
      status: 'REVERTIDO',
      idempotencyKey: 'c-2',
      createdBy: userId,
      createdAt: ctx.now,
    },
  ];

  const commissionRepo: CommissionRepository = {
    async findRecordsByBarber() {
      return [];
    },
    async findPaymentsByBarber() {
      return [];
    },
    async findRecordByIdempotencyKey() {
      return null;
    },
    async findPaymentByIdempotencyKey() {
      return null;
    },
    async findRecordById() {
      return null;
    },
    async findPaymentById() {
      return null;
    },
    async findAllRecords() {
      return commissionRecords;
    },
    async findAllPayments() {
      return [];
    },
    async findPaymentDistributions() {
      return [];
    },
    async saveRecord(record) {
      return record;
    },
    async savePayment(payment) {
      return payment;
    },
    async saveDistribution(distribution) {
      return distribution;
    },
    async updateRecord(record) {
      return record;
    },
    async updatePayment(payment) {
      return payment;
    },
  };

  const closings: DailyClosing[] = [
    {
      id: 'cl-1',
      accountId: 'acc-1',
      closingDate: '2026-10-10',
      realBalance: { amount: '100.00', currency: 'ARS' },
      status: 'CONFIRMADO',
      createdBy: userId,
      createdAt: ctx.now,
    },
    {
      id: 'cl-2',
      accountId: 'acc-1',
      closingDate: '2026-10-12',
      realBalance: { amount: '150.00', currency: 'ARS' },
      status: 'CONFIRMADO',
      createdBy: userId,
      createdAt: ctx.now,
    },
  ];

  const closingsRepo: DailyClosingRepository = {
    async findByAccountAndDate() {
      return null;
    },
    async findAll() {
      return closings;
    },
    async save(closing) {
      return closing;
    },
  };

  const service = new ReportsService({
    masters,
    movements,
    obligations: obligationsRepo,
    applications: applicationsRepo,
    auditHistory,
    journalEntries: journalEntriesRepo,
    incomes: incomeRepo,
    commissions: commissionRepo,
    closings: closingsRepo,
    authorize,
  });

  return { service };
}

describe('ReportsService.availabilityReport', () => {
  it('suma solo cuentas PROPIAS disponibles y lista todas', async () => {
    const { service } = createService();

    const result = await service.availabilityReport(ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.lines).toHaveLength(3);
    expect(result.value.totalAvailable.amount).toBe('1000.00');
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.availabilityReport(ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});

describe('ReportsService.obligationsReport', () => {
  it('marca vencidas y agrupa por estado', async () => {
    const { service } = createService();

    const result = await service.obligationsReport(ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.lines).toHaveLength(3);
    expect(result.value.byStatus.PENDIENTE?.count).toBe(1);
    expect(result.value.byStatus.PAGADA?.count).toBe(1);
    expect(result.value.overdue.count).toBe(1);
    expect(result.value.overdue.totalMinor).toBe(10000n);
    expect(result.value.pendingTotal).toEqual({ amount: '200.00', currency: 'ARS' });
  });
});

describe('ReportsService.payableObligations', () => {
  it('lista solo pagables con saldo pendiente', async () => {
    const { service } = createService();
    const result = await service.payableObligations(ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.lines).toHaveLength(2);
    const ob1 = result.value.lines.find((l) => l.id === 'ob-1');
    expect(ob1?.pendingAmount.amount).toBe('70.00');
    const ob3 = result.value.lines.find((l) => l.id === 'ob-3');
    expect(ob3).toBeUndefined();
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.payableObligations(ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});

describe('ReportsService.auditHistory', () => {
  it('devuelve los eventos de la entidad', async () => {
    const { service } = createService();

    const result = await service.auditHistory(ctx, { entityType: 'obligation', entityId: 'ob-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.events).toHaveLength(1);
    expect(result.value.events[0].action).toBe('OBLIGATION_CREATED');
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.auditHistory(ctx, { entityType: 'obligation', entityId: 'ob-1' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});

describe('ReportsService.incomeStatement', () => {
  it('agrega asientos por linea de resultado', async () => {
    const { service } = createService();

    const result = await service.incomeStatement(ctx, { periodId: 'period-1' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.totalIncomeMinor).toBe(10000n);
    expect(result.value.totalExpenseMinor).toBe(3000n);
    expect(result.value.netResultMinor).toBe(7000n);
    expect(result.value.lines).toHaveLength(2);
  });

  it('rechaza periodId vacio', async () => {
    const { service } = createService();

    const result = await service.incomeStatement(ctx, { periodId: '   ' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('MISSING_REQUIRED_FIELD');
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.incomeStatement(ctx, { periodId: 'period-1' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});

describe('ReportsService.libroDiario', () => {
  it('devuelve todos los asientos', async () => {
    const { service } = createService();

    const result = await service.libroDiario(ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.entries).toHaveLength(2);
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.libroDiario(ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});

describe('ReportsService.dailyStatus', () => {
  it('suma solo CONFIRMADO de hoy y el cierre mas reciente', async () => {
    const { service } = createService();

    const result = await service.dailyStatus(ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // today = 2026-10-13 (ctx.now). inc-1 (150) cuenta, inc-2 (otra fecha) e inc-3 (REVERTIDO) no.
    expect(result.value.incomeToday.amount).toBe('150.00');
    // c-1 (30) cuenta, c-2 (REVERTIDO) no.
    expect(result.value.commissionsToday.amount).toBe('30.00');
    expect(result.value.lastClosingDate).toBe('2026-10-12');
  });

  it('rechaza sin permiso', async () => {
    const denied: Authorizer = async () => ({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Sin permiso.', recoverable: false },
    });
    const { service } = createService({ authorize: denied });

    const result = await service.dailyStatus(ctx);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('PERMISSION_DENIED');
  });
});
