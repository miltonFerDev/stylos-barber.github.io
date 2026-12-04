import type { AccountMovementRepository } from '../domain/account-movements';
import type { AuditRecorder } from '../domain/audit';
import { domainError } from '../domain/errors';
import {
  distributionsMatchIncome,
  splitIibb,
  totalIncomeMinor,
  type IncomeDistribution,
  type IncomeRecord,
} from '../domain/incomes';
import type { JournalLineDraft } from '../domain/journal';
import { isCurrentAt } from '../domain/masters';
import { isValidMoneyAmount, toMinor } from '../domain/money';
import { isPeriodOpen } from '../domain/periods';
import type { AccountingPeriodRepository, JournalEntryRepository, JournalService } from './journal-service';
import type { MasterRepository } from './master-data-service';
import type { Authorizer } from './permission-service';
import type { TarjetaRepository } from './tarjetas-service';
import type { CommandContext, Money, Result } from '../domain/types';

export type RegisterDailyIncomeCommand = {
  effectiveDate: string;
  periodId: string;
  serviceAmount: Money;
  productAmount: Money;
  distributions: Array<{ accountId: string; amount: Money }>;
  cardAmount?: Money;
  adjustmentNote?: string;
};

export type ReverseIncomeCommand = {
  incomeId: string;
  reason: string;
  reversalDate: string;
  periodId: string;
};

export type IncomeRecordRepository = {
  findByIdempotencyKey(key: string): Promise<IncomeRecord | null>;
  findById(id: string): Promise<IncomeRecord | null>;
  findAll(): Promise<IncomeRecord[]>;
  save(record: IncomeRecord): Promise<IncomeRecord>;
  update(record: IncomeRecord): Promise<IncomeRecord>;
};

export type IncomeDistributionRepository = {
  save(distribution: IncomeDistribution): Promise<IncomeDistribution>;
  findByIncomeRecord(incomeRecordId: string): Promise<IncomeDistribution[]>;
};

export type IncomesServiceDependencies = {
  incomes: IncomeRecordRepository;
  distributions: IncomeDistributionRepository;
  movements: AccountMovementRepository;
  masters: MasterRepository;
  periods: AccountingPeriodRepository;
  journal: Pick<JournalService, 'postEntry' | 'reverseEntry'>;
  journalEntries: Pick<JournalEntryRepository, 'findBySourceDocument'>;
  authorize: Authorizer;
  audit: AuditRecorder;
  createId: () => string;
  incomeLedgerAccounts: { servicios: string; productos: string };
  tarjetas: TarjetaRepository;
  tarjetasLedgerAccountId: string;
  iibb: { rateBps: number; ledgerAccountId: string };
};

export class IncomesService {
  constructor(private readonly dependencies: IncomesServiceDependencies) {}

  async registerDailyIncome(ctx: CommandContext, command: RegisterDailyIncomeCommand): Promise<Result<IncomeRecord>> {
    const authorized = await this.dependencies.authorize(ctx, 'REGISTER_DAILY_INCOME');
    if (!authorized.ok) return authorized;

    const previous = await this.dependencies.incomes.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) {
      return { ok: true, value: previous };
    }

    if (command.effectiveDate.trim().length === 0 || command.periodId.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'La fecha efectiva y el periodo son obligatorios.', true, {
          fields: ['effectiveDate', 'periodId'],
        }),
      };
    }

    const card = command.cardAmount ?? { amount: '0.00', currency: command.serviceAmount.currency };

    const allAmounts = [command.serviceAmount, command.productAmount, card, ...command.distributions.map(d => d.amount)];
    if (allAmounts.some(m => !isValidMoneyAmount(m.amount))) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'Uno de los importes es invalido.', true),
      };
    }

    if (totalIncomeMinor(command.serviceAmount, command.productAmount) <= 0n) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'El ingreso total debe ser mayor a cero.', true),
      };
    }

    if (!distributionsMatchIncome(command.distributions.map(d => d.amount), command.serviceAmount, command.productAmount, card)) {
      return {
        ok: false,
        error: domainError('INCOME_DISTRIBUTION_MISMATCH', 'La suma de distribuciones y la tarjeta debe igualar el ingreso total.', true),
      };
    }

    for (const distribution of command.distributions) {
      const account = await this.dependencies.masters.findById('ACCOUNT', distribution.accountId);
      if (!account || account.entityType !== 'ACCOUNT') {
        return {
          ok: false,
          error: domainError('MASTER_NOT_FOUND', 'La cuenta receptora no existe.', true, {
            id: distribution.accountId,
          }),
        };
      }
      if (account.ownership !== 'PROPIA' || !account.isAvailable || !isCurrentAt(account, ctx.now)) {
        return {
          ok: false,
          error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta receptora no esta disponible.', true, {
            accountId: account.id,
          }),
        };
      }
    }

    const period = await this.dependencies.periods.findById(command.periodId);
    if (!period) {
      return {
        ok: false,
        error: domainError('PERIOD_NOT_FOUND', 'El periodo contable no existe.', true, { periodId: command.periodId }),
      };
    }
    if (!isPeriodOpen(period)) {
      return {
        ok: false,
        error: domainError('PERIOD_CLOSED', 'No se puede registrar ingreso en un periodo cerrado o en revision.', true, {
          periodId: period.id,
          status: period.status,
        }),
      };
    }

    const currency = command.serviceAmount.currency;
    const zero: Money = { amount: '0.00', currency };

    const debitLines: JournalLineDraft[] = [];
    for (const distribution of command.distributions) {
      const account = await this.dependencies.masters.findById('ACCOUNT', distribution.accountId);
      if (!account || account.entityType !== 'ACCOUNT') continue;

      if (account.kind === 'BILLETERA') {
        // Mercado Pago retiene 2,5% de IIBB (SIRCUPA): va a un activo, no a la billetera.
        const split = splitIibb(distribution.amount, this.dependencies.iibb.rateBps);
        debitLines.push({ ledgerAccountId: account.ledgerAccountId, debit: split.net, credit: zero });
        debitLines.push({ ledgerAccountId: this.dependencies.iibb.ledgerAccountId, debit: split.retention, credit: zero });
      } else {
        debitLines.push({ ledgerAccountId: account.ledgerAccountId, debit: distribution.amount, credit: zero });
      }
    }

    // La parte pagada con tarjeta va a "Tarjetas a liquidar" (activo), no a una cuenta de caja/banco.
    if (toMinor(card) > 0n) {
      debitLines.push({
        ledgerAccountId: this.dependencies.tarjetasLedgerAccountId,
        debit: card,
        credit: zero,
      });
    }

    const creditLines: JournalLineDraft[] = [];
    if (toMinor(command.serviceAmount) > 0n) {
      creditLines.push({
        ledgerAccountId: this.dependencies.incomeLedgerAccounts.servicios,
        debit: zero,
        credit: command.serviceAmount,
      });
    }
    if (toMinor(command.productAmount) > 0n) {
      creditLines.push({
        ledgerAccountId: this.dependencies.incomeLedgerAccounts.productos,
        debit: zero,
        credit: command.productAmount,
      });
    }

    const incomeId = this.dependencies.createId();

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'income_record',
      sourceDocumentId: incomeId,
      description: 'Ingreso diario',
      lines: [...debitLines, ...creditLines],
    });

    if (!entryResult.ok) return entryResult;

    for (const distribution of command.distributions) {
      const netAmount = await this.netMovementAmount(distribution.accountId, distribution.amount);
      await this.dependencies.movements.save({
        id: this.dependencies.createId(),
        accountId: distribution.accountId,
        effectiveDate: command.effectiveDate,
        amount: netAmount,
        direction: 'IN',
        sourceDocumentType: 'income_record',
        sourceDocumentId: incomeId,
        journalEntryId: entryResult.value.id,
        idempotencyKey: `${ctx.idempotencyKey}:${distribution.accountId}`,
        createdAt: ctx.now,
      });
    }

    const incomeRecord: IncomeRecord = {
      id: incomeId,
      effectiveDate: command.effectiveDate,
      serviceAmount: command.serviceAmount,
      productAmount: command.productAmount,
      status: 'CONFIRMADO',
      periodId: command.periodId,
      adjustmentNote: command.adjustmentNote ?? null,
      idempotencyKey: ctx.idempotencyKey,
      source: 'REAL',
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };

    await this.dependencies.incomes.save(incomeRecord);

    for (const distribution of command.distributions) {
      await this.dependencies.distributions.save({
        id: this.dependencies.createId(),
        incomeRecordId: incomeId,
        accountId: distribution.accountId,
        amount: distribution.amount,
      });
    }

    if (toMinor(card) > 0n) {
      await this.dependencies.tarjetas.save({
        id: this.dependencies.createId(),
        kind: 'VENTA',
        accountId: null,
        effectiveDate: command.effectiveDate,
        amount: card,
        status: 'CONFIRMADO',
        idempotencyKey: `${ctx.idempotencyKey}:card`,
        createdBy: ctx.actorUserId,
        createdAt: ctx.now,
      });
    }

    await this.dependencies.audit.record({
      entityType: 'income_record',
      entityId: incomeRecord.id,
      action: 'INCOME_CREATED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: incomeRecord };
  }

  async reverseIncome(ctx: CommandContext, command: ReverseIncomeCommand): Promise<Result<IncomeRecord>> {
    const authorized = await this.dependencies.authorize(ctx, 'REVERSE_RECORD');
    if (!authorized.ok) return authorized;

    if (command.reason.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REASON', 'La reversión requiere un motivo.', true),
      };
    }

    const income = await this.dependencies.incomes.findById(command.incomeId);
    if (!income) {
      return {
        ok: false,
        error: domainError('INCOME_NOT_FOUND', 'El ingreso no existe.', true, { incomeId: command.incomeId }),
      };
    }

    if (income.status !== 'CONFIRMADO') {
      const code = income.status === 'REVERTIDO' ? 'REVERSAL_ALREADY_EXISTS' : 'INVALID_INCOME_STATE';
      return {
        ok: false,
        error: domainError(code, 'El ingreso no se puede revertir en su estado actual.', true, {
          incomeId: income.id,
          status: income.status,
        }),
      };
    }

    const entry = await this.dependencies.journalEntries.findBySourceDocument('income_record', income.id);
    if (!entry) {
      return {
        ok: false,
        error: domainError('ENTRY_NOT_FOUND', 'El asiento del ingreso no existe.', true, { incomeId: income.id }),
      };
    }

    const reversalEntry = await this.dependencies.journal.reverseEntry(ctx, {
      originalEntryId: entry.id,
      periodId: command.periodId,
      entryDate: command.reversalDate,
      reason: command.reason.trim(),
    });
    if (!reversalEntry.ok) return reversalEntry;

    const distributions = await this.dependencies.distributions.findByIncomeRecord(income.id);
    for (const distribution of distributions) {
      const netAmount = await this.netMovementAmount(distribution.accountId, distribution.amount);
      await this.dependencies.movements.save({
        id: this.dependencies.createId(),
        accountId: distribution.accountId,
        effectiveDate: command.reversalDate,
        amount: netAmount,
        direction: 'OUT',
        sourceDocumentType: 'income_record_reversal',
        sourceDocumentId: income.id,
        journalEntryId: reversalEntry.value.id,
        idempotencyKey: `${ctx.idempotencyKey}:${distribution.accountId}`,
        createdAt: ctx.now,
      });
    }

    // Si el ingreso incluyó tarjeta, la dejamos fuera del pendiente de liquidar.
    const cardTarjeta = await this.dependencies.tarjetas.findByIdempotencyKey(`${income.idempotencyKey}:card`);
    if (cardTarjeta && cardTarjeta.status === 'CONFIRMADO') {
      await this.dependencies.tarjetas.markReverted(cardTarjeta.id);
    }

    const updatedIncome: IncomeRecord = { ...income, status: 'REVERTIDO' };
    await this.dependencies.incomes.update(updatedIncome);

    await this.dependencies.audit.record({
      entityType: 'income_record',
      entityId: income.id,
      action: 'INCOME_REVERSED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: command.reason.trim(),
    });

    return { ok: true, value: updatedIncome };
  }

  /**
   * Neto que realmente entra a la cuenta: para Mercado Pago es el monto menos la
   * retención de IIBB (el bruto nunca toca la billetera). Para el resto, es el total.
   */
  private async netMovementAmount(accountId: string, amount: Money): Promise<Money> {
    const account = await this.dependencies.masters.findById('ACCOUNT', accountId);
    if (account?.entityType === 'ACCOUNT' && account.kind === 'BILLETERA') {
      return splitIibb(amount, this.dependencies.iibb.rateBps).net;
    }
    return amount;
  }
}
