import type { AccountMovement, AccountMovementRepository } from '../domain/account-movements';
import type { AuditEvent } from '../domain/audit';
import { minorToMoney, movementNet } from '../domain/closings';
import { domainError } from '../domain/errors';
import { activeReservedByAccount } from '../domain/reserve-funds';
import type { JournalEntry } from '../domain/journal';
import type { AccountKind, AccountOwnership } from '../domain/masters';
import type { ObligationPriority, ObligationStatus } from '../domain/obligations';
import {
  computeDailyStatus,
  computeIncomeStatement,
  isOverdue,
  obligationAmount,
  overdueSummary,
  pendingObligationsTotal,
  summarizeByStatus,
  type DailyStatus,
  type IncomeStatementTotals,
  type ObligationBucket,
} from '../domain/reports';
import { exigibleOf, moneyToMinor } from '../domain/payments';
import type { DailyClosingRepository } from './closings-service';
import type { CommissionRepository } from './commissions-service';
import type { IncomeRecordRepository } from './incomes-service';
import type { MasterRepository } from './master-data-service';
import type { ObligationRepository } from './obligations-service';
import type { PaymentApplicationRepository } from './payments-service';
import type { ReserveFundRepository, ReserveFundMovementRepository } from './reserve-funds-service';
import type { Authorizer } from './permission-service';
import type { CommandContext, Currency, Money, Result } from '../domain/types';

export type AuditQueryRepository = {
  findByEntity(entityType: string, entityId: string): Promise<AuditEvent[]>;
  findAll(): Promise<AuditEvent[]>;
};

export type JournalEntryQueryRepository = {
  findByPeriod(periodId: string): Promise<JournalEntry[]>;
  findAll(): Promise<JournalEntry[]>;
};

export type AvailabilityLine = {
  accountId: string;
  name: string;
  kind: AccountKind;
  ownership: AccountOwnership;
  currency: Currency;
  balance: Money;
  reserved: Money;
  isAvailable: boolean;
};

export type AvailabilityReport = {
  lines: AvailabilityLine[];
  totalAvailable: Money;
  currency: Currency;
};

export type ObligationLine = {
  id: string;
  concept: string;
  status: ObligationStatus;
  dueDate: string;
  amount: Money;
  isOverdue: boolean;
  priority: ObligationPriority;
  expectedPaymentDate: string | null;
  isEstimated: boolean;
};

export type ObligationsReport = {
  lines: ObligationLine[];
  byStatus: Partial<Record<ObligationStatus, ObligationBucket>>;
  overdue: ObligationBucket;
  pendingTotal: Money;
  currency: Currency;
};

export type PayableObligationLine = {
  id: string;
  concept: string;
  dueDate: string;
  pendingAmount: Money;
  status: ObligationStatus;
};

export type PayableObligationsReport = {
  lines: PayableObligationLine[];
  currency: Currency;
};

export type AuditHistoryReport = {
  entityType: string;
  entityId: string;
  events: AuditEvent[];
};

export type AuditLogReport = {
  events: AuditEvent[];
};

export type AuditHistoryCommand = {
  entityType: string;
  entityId: string;
};

export type IncomeStatementCommand = {
  periodId: string;
};

export type IncomeStatement = IncomeStatementTotals & {
  periodId: string;
  currency: Currency;
};

export type LibroDiarioReport = {
  entries: JournalEntry[];
};

export type ReportsServiceDependencies = {
  masters: MasterRepository;
  movements: AccountMovementRepository;
  obligations: ObligationRepository;
  applications: PaymentApplicationRepository;
  auditHistory: AuditQueryRepository;
  journalEntries: JournalEntryQueryRepository;
  incomes: IncomeRecordRepository;
  commissions: CommissionRepository;
  closings: DailyClosingRepository;
  authorize: Authorizer;
  funds?: ReserveFundRepository;
  fundMovements?: ReserveFundMovementRepository;
};

export class ReportsService {
  constructor(private readonly dependencies: ReportsServiceDependencies) {}

  async availabilityReport(ctx: CommandContext): Promise<Result<AvailabilityReport>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_BALANCES');
    if (!authorized.ok) return authorized;

    const accounts = await this.dependencies.masters.findAll('ACCOUNT');
    const accountIds = accounts.filter((m) => m.entityType === 'ACCOUNT').map((m) => m.id);
    const allMovements = accountIds.length > 0 ? await this.dependencies.movements.findByAccountIds(accountIds) : [];

    // Apartados: saldo de los fondos de previsión ACTIVOS por cuenta.
    let reservedByAccount = new Map<string, bigint>();
    if (this.dependencies.funds && this.dependencies.fundMovements) {
      const [funds, fundMovements] = await Promise.all([
        this.dependencies.funds.findAll(),
        this.dependencies.fundMovements.findAll(),
      ]);
      reservedByAccount = activeReservedByAccount(funds, fundMovements);
    }

    const movementsByAccount = new Map<string, AccountMovement[]>();
    for (const movement of allMovements) {
      const list = movementsByAccount.get(movement.accountId) ?? [];
      list.push(movement);
      movementsByAccount.set(movement.accountId, list);
    }

    const lines: AvailabilityLine[] = [];
    let totalMinor = 0n;
    let currency: Currency = 'ARS';

    for (const master of accounts) {
      if (master.entityType !== 'ACCOUNT') continue;

      const netMinor = movementNet(movementsByAccount.get(master.id) ?? []);
      const reservedMinor = reservedByAccount.get(master.id) ?? 0n;

      currency = master.currency;
      lines.push({
        accountId: master.id,
        name: master.name,
        kind: master.kind,
        ownership: master.ownership,
        currency: master.currency,
        balance: minorToMoney(netMinor - reservedMinor, master.currency),
        reserved: minorToMoney(reservedMinor, master.currency),
        isAvailable: master.isAvailable,
      });

      if (master.ownership === 'PROPIA' && master.isAvailable) {
        totalMinor += netMinor - reservedMinor;
      }
    }

    return {
      ok: true,
      value: { lines, totalAvailable: minorToMoney(totalMinor, currency), currency },
    };
  }

  async obligationsReport(ctx: CommandContext): Promise<Result<ObligationsReport>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_BALANCES');
    if (!authorized.ok) return authorized;

    const obligations = await this.dependencies.obligations.findAll();

    const lines: ObligationLine[] = obligations.map((obligation) => ({
      id: obligation.id,
      concept: obligation.concept,
      status: obligation.status,
      dueDate: obligation.dueDate,
      amount: obligationAmount(obligation),
      isOverdue: isOverdue(obligation, ctx.now),
      priority: obligation.priority,
      expectedPaymentDate: obligation.expectedPaymentDate,
      isEstimated: obligation.isEstimated,
    }));

    return {
      ok: true,
      value: {
        lines,
        byStatus: summarizeByStatus(obligations),
        overdue: overdueSummary(obligations, ctx.now),
        pendingTotal: minorToMoney(pendingObligationsTotal(obligations), 'ARS'),
        currency: 'ARS',
      },
    };
  }

  async dailyStatus(ctx: CommandContext): Promise<Result<DailyStatus>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_BALANCES');
    if (!authorized.ok) return authorized;

    const [incomes, commissions, closings] = await Promise.all([
      this.dependencies.incomes.findAll(),
      this.dependencies.commissions.findAllRecords(),
      this.dependencies.closings.findAll(),
    ]);

    const today = ctx.now.slice(0, 10);
    return { ok: true, value: computeDailyStatus(incomes, commissions, closings, today, 'ARS') };
  }

  async payableObligations(ctx: CommandContext): Promise<Result<PayableObligationsReport>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_BALANCES');
    if (!authorized.ok) return authorized;

    const obligations = await this.dependencies.obligations.findAll();
    const payable = obligations.filter(
      (o) => o.status === 'PENDIENTE' || o.status === 'PROGRAMADA' || o.status === 'PARCIAL'
    );

    const applications = await this.dependencies.applications.findAll();
    const appliedByObligation = new Map<string, bigint>();
    for (const app of applications) {
      const current = appliedByObligation.get(app.obligationId) ?? 0n;
      appliedByObligation.set(app.obligationId, current + moneyToMinor(app.appliedAmount));
    }

    const lines: PayableObligationLine[] = payable.map((o) => {
      const exigible = exigibleOf(o);
      const pendingMinor = moneyToMinor(exigible) - (appliedByObligation.get(o.id) ?? 0n);
      return {
        id: o.id,
        concept: o.concept,
        dueDate: o.dueDate,
        pendingAmount: minorToMoney(pendingMinor < 0n ? 0n : pendingMinor, exigible.currency),
        status: o.status,
      };
    });

    return { ok: true, value: { lines, currency: 'ARS' } };
  }

  async auditHistory(ctx: CommandContext, command: AuditHistoryCommand): Promise<Result<AuditHistoryReport>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_AUDIT');
    if (!authorized.ok) return authorized;

    if (command.entityType.trim().length === 0 || command.entityId.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'La entidad y su id son obligatorios.', true, {
          fields: ['entityType', 'entityId'],
        }),
      };
    }

    const events = await this.dependencies.auditHistory.findByEntity(command.entityType, command.entityId);

    return {
      ok: true,
      value: { entityType: command.entityType, entityId: command.entityId, events },
    };
  }

  async auditLog(ctx: CommandContext): Promise<Result<AuditLogReport>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_AUDIT');
    if (!authorized.ok) return authorized;

    const events = await this.dependencies.auditHistory.findAll();
    return { ok: true, value: { events } };
  }

  async incomeStatement(ctx: CommandContext, command: IncomeStatementCommand): Promise<Result<IncomeStatement>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_BALANCES');
    if (!authorized.ok) return authorized;

    if (command.periodId.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'El periodo contable es obligatorio.', true, {
          field: 'periodId',
        }),
      };
    }

    const entries = await this.dependencies.journalEntries.findByPeriod(command.periodId);
    const resultLines = (await this.dependencies.masters.findAll('RESULT_LINE')).filter(
      (master) => master.entityType === 'RESULT_LINE'
    );

    const totals = computeIncomeStatement(entries, resultLines);

    return {
      ok: true,
      value: { periodId: command.periodId, currency: 'ARS', ...totals },
    };
  }

  /** Todos los asientos con sus líneas, ordenados por fecha (libro diario). */
  async libroDiario(ctx: CommandContext): Promise<Result<LibroDiarioReport>> {
    const authorized = await this.dependencies.authorize(ctx, 'VIEW_BALANCES');
    if (!authorized.ok) return authorized;

    const entries = await this.dependencies.journalEntries.findAll();
    return { ok: true, value: { entries } };
  }
}
