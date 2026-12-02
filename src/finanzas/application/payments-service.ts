import type { AccountMovementRepository } from '../domain/account-movements';
import type { AuditRecorder } from '../domain/audit';
import { domainError } from '../domain/errors';
import type { JournalLineDraft } from '../domain/journal';
import { isCurrentAt } from '../domain/masters';
import { isPeriodOpen } from '../domain/periods';
import { validatePositiveAmount, type Obligation } from '../domain/obligations';
import { fundBalance, type ReserveFund } from '../domain/reserve-funds';
import {
  exigibleOf,
  moneyToMinor,
  nextObligationStatus,
  statusAfterApplied,
  sumAppliedMinor,
  type Payment,
  type PaymentApplication,
} from '../domain/payments';
import type { AccountingPeriodRepository, JournalEntryRepository, JournalService } from './journal-service';
import type { MasterRepository } from './master-data-service';
import type { ObligationRepository } from './obligations-service';
import type { Authorizer } from './permission-service';
import type { ReserveFundRepository, ReserveFundMovementRepository } from './reserve-funds-service';
import type { CommandContext, Money, Result } from '../domain/types';

export type PaymentApplicationCommand = {
  obligationId: string;
  appliedAmount: Money;
};

export type RegisterPaymentCommand = {
  accountId: string;
  effectiveDate: string;
  periodId: string;
  amount: Money;
  applications: PaymentApplicationCommand[];
  concept?: string;
  resultLineId?: string;
  fundId?: string;
};

export type ReversePaymentCommand = {
  paymentId: string;
  reason: string;
  reversalDate: string;
  periodId: string;
};

export type PaymentRepository = {
  findByIdempotencyKey(key: string): Promise<Payment | null>;
  findById(id: string): Promise<Payment | null>;
  findAll(): Promise<Payment[]>;
  save(payment: Payment): Promise<Payment>;
  update(payment: Payment): Promise<Payment>;
};

export type PaymentApplicationRepository = {
  findAll(): Promise<PaymentApplication[]>;
  findByObligation(obligationId: string): Promise<PaymentApplication[]>;
  findByPayment(paymentId: string): Promise<PaymentApplication[]>;
  save(application: PaymentApplication): Promise<PaymentApplication>;
  markReversedByPayment(paymentId: string, reversedAt: string): Promise<void>;
};

export type { AccountMovementRepository };

export type PaymentsServiceDependencies = {
  payments: PaymentRepository;
  applications: PaymentApplicationRepository;
  movements: AccountMovementRepository;
  obligations: ObligationRepository;
  masters: MasterRepository;
  periods: AccountingPeriodRepository;
  journal: Pick<JournalService, 'postEntry' | 'reverseEntry'>;
  journalEntries: Pick<JournalEntryRepository, 'findBySourceDocument'>;
  authorize: Authorizer;
  audit: AuditRecorder;
  createId: () => string;
  funds?: ReserveFundRepository;
  fundMovements?: ReserveFundMovementRepository;
};

export class PaymentsService {
  constructor(private readonly dependencies: PaymentsServiceDependencies) {}

  async registerPayment(ctx: CommandContext, command: RegisterPaymentCommand): Promise<Result<Payment>> {
    const authorized = await this.dependencies.authorize(ctx, 'CONFIRM_PAYMENT');
    if (!authorized.ok) return authorized;

    const previous = await this.dependencies.payments.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) {
      // Opción 2: el reintento completa el descuento del fondo si faltó.
      if (command.fundId) {
        const recorded = await this.recordFundWithdrawal(ctx, command, command.accountId, previous.id);
        if (!recorded.ok) return recorded;
      }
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

    const amount = validatePositiveAmount(command.amount);
    if (!amount.ok) return amount;

    const hasApplications = command.applications.length > 0;
    if (!hasApplications) {
      if (!command.concept?.trim() || !command.resultLineId?.trim()) {
        return {
          ok: false,
          error: domainError('MISSING_REQUIRED_FIELD', 'El egreso directo requiere concepto y linea de resultado.', true, {
            fields: ['concept', 'resultLineId'],
          }),
        };
      }
    }

    const account = await this.dependencies.masters.findById('ACCOUNT', command.accountId);
    if (!account || account.entityType !== 'ACCOUNT') {
      return {
        ok: false,
        error: domainError('MASTER_NOT_FOUND', 'La cuenta pagadora no existe.', true, { id: command.accountId }),
      };
    }
    if (account.ownership !== 'PROPIA' || !account.isAvailable || !account.isReconcilable || !isCurrentAt(account, ctx.now)) {
      return {
        ok: false,
        error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta no esta disponible para pagar.', true, {
          accountId: account.id,
          ownership: account.ownership,
        }),
      };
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
        error: domainError('PERIOD_CLOSED', 'No se puede pagar en un periodo cerrado o en revision.', true, {
          periodId: period.id,
          status: period.status,
        }),
      };
    }

    // Pago desde un fondo: valida antes de postear para no dejar asientos a medias.
    if (command.fundId) {
      const fund = await this.validateFundForPayment(command, account.id);
      if (!fund.ok) return fund;
    }

    if (hasApplications) {
      const appliedTotal = sumAppliedMinor(command.applications.map(app => app.appliedAmount));
      const amountMinor = moneyToMinor(command.amount);
      if (appliedTotal !== amountMinor) {
        return {
          ok: false,
          error: domainError('PAYMENT_APPLICATION_MISMATCH', 'La suma de aplicaciones debe igualar el importe del pago.', true, {
            applied: appliedTotal.toString(),
            amount: amountMinor.toString(),
          }),
        };
      }
    }

    const zero: Money = { amount: '0.00', currency: command.amount.currency };
    const debitLines: JournalLineDraft[] = [];

    for (const app of command.applications) {
      const obligation = await this.dependencies.obligations.findById(app.obligationId);
      if (!obligation) {
        return {
          ok: false,
          error: domainError('OBLIGATION_NOT_FOUND', 'La obligacion no existe.', true, {
            obligationId: app.obligationId,
          }),
        };
      }

      if (obligation.status !== 'PENDIENTE' && obligation.status !== 'PROGRAMADA' && obligation.status !== 'PARCIAL') {
        return {
          ok: false,
          error: domainError('INVALID_OBLIGATION_STATE', 'La obligacion no se puede pagar en su estado actual.', true, {
            obligationId: obligation.id,
            status: obligation.status,
          }),
        };
      }

      const resultLine = await this.dependencies.masters.findById('RESULT_LINE', obligation.resultLineId);
      if (!resultLine || resultLine.entityType !== 'RESULT_LINE') {
        return {
          ok: false,
          error: domainError('MASTER_NOT_FOUND', 'La linea de resultado de la obligacion no existe.', true, {
            id: obligation.resultLineId,
          }),
        };
      }

      const existingApps = await this.dependencies.applications.findByObligation(obligation.id);
      const existingMinor = sumAppliedMinor(existingApps.map(e => e.appliedAmount));
      const newMinor = moneyToMinor(app.appliedAmount);
      const exigibleMinor = moneyToMinor(exigibleOf(obligation));

      if (existingMinor + newMinor > exigibleMinor) {
        return {
          ok: false,
          error: domainError('PAYMENT_EXCEEDS_PENDIENTE', 'El pago supera el saldo pendiente de la obligacion.', true, {
            obligationId: obligation.id,
            pendiente: (exigibleMinor - existingMinor).toString(),
            aplicado: newMinor.toString(),
          }),
        };
      }

      debitLines.push({
        ledgerAccountId: resultLine.ledgerAccountId,
        debit: app.appliedAmount,
        credit: zero,
      });
    }

    if (!hasApplications) {
      const resultLine = await this.dependencies.masters.findById('RESULT_LINE', command.resultLineId as string);
      if (!resultLine || resultLine.entityType !== 'RESULT_LINE') {
        return {
          ok: false,
          error: domainError('MASTER_NOT_FOUND', 'La linea de resultado no existe.', true, {
            id: command.resultLineId,
          }),
        };
      }
      if (resultLine.nature !== 'COSTO' && resultLine.nature !== 'GASTO') {
        return {
          ok: false,
          error: domainError('VALIDATION_FAILED', 'La linea de resultado de un egreso debe ser de costo o gasto.', true, {
            resultLineId: resultLine.id,
            nature: resultLine.nature,
          }),
        };
      }
      debitLines.push({
        ledgerAccountId: resultLine.ledgerAccountId,
        debit: command.amount,
        credit: zero,
      });
    }

    const paymentId = this.dependencies.createId();

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'payment',
      sourceDocumentId: paymentId,
      description: hasApplications ? command.concept?.trim() || 'Pago de obligaciones' : (command.concept as string).trim(),
      lines: [
        ...debitLines,
        {
          ledgerAccountId: account.ledgerAccountId,
          debit: zero,
          credit: command.amount,
        },
      ],
    });

    if (!entryResult.ok) return entryResult;

    await this.dependencies.movements.save({
      id: this.dependencies.createId(),
      accountId: account.id,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      direction: 'OUT',
      sourceDocumentType: 'payment',
      sourceDocumentId: paymentId,
      journalEntryId: entryResult.value.id,
      idempotencyKey: ctx.idempotencyKey,
      createdAt: ctx.now,
    });

    const payment: Payment = {
      id: paymentId,
      effectiveDate: command.effectiveDate,
      accountId: account.id,
      amount: command.amount,
      status: 'CONFIRMADO',
      attachmentRequired: false,
      idempotencyKey: ctx.idempotencyKey,
      source: 'REAL',
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };

    await this.dependencies.payments.save(payment);

    if (command.fundId) {
      const recorded = await this.recordFundWithdrawal(ctx, command, account.id, paymentId);
      if (!recorded.ok) return recorded;
    }

    for (const app of command.applications) {
      await this.dependencies.applications.save({
        id: this.dependencies.createId(),
        paymentId,
        obligationId: app.obligationId,
        appliedAmount: app.appliedAmount,
      });

      const obligation = await this.dependencies.obligations.findById(app.obligationId);
      if (!obligation) continue;

      const existingApps = await this.dependencies.applications.findByObligation(obligation.id);
      const totalMinor = sumAppliedMinor(existingApps.map(e => e.appliedAmount));
      const exigibleMinor = moneyToMinor(exigibleOf(obligation));

      const updated: Obligation = { ...obligation, status: nextObligationStatus(totalMinor, exigibleMinor) };
      await this.dependencies.obligations.update(updated);
    }

    await this.dependencies.audit.record({
      entityType: 'payment',
      entityId: payment.id,
      action: 'PAYMENT_CREATED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: payment };
  }

  async reversePayment(ctx: CommandContext, command: ReversePaymentCommand): Promise<Result<Payment>> {
    const authorized = await this.dependencies.authorize(ctx, 'REVERSE_PAYMENT');
    if (!authorized.ok) return authorized;

    if (command.reason.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REASON', 'La reversión requiere un motivo.', true),
      };
    }

    const payment = await this.dependencies.payments.findById(command.paymentId);
    if (!payment) {
      return {
        ok: false,
        error: domainError('PAYMENT_NOT_FOUND', 'El pago no existe.', true, { paymentId: command.paymentId }),
      };
    }

    if (payment.status !== 'CONFIRMADO') {
      const code = payment.status === 'REVERTIDO' ? 'REVERSAL_ALREADY_EXISTS' : 'INVALID_PAYMENT_STATE';
      return {
        ok: false,
        error: domainError(code, 'El pago no se puede revertir en su estado actual.', true, {
          paymentId: payment.id,
          status: payment.status,
        }),
      };
    }

    const entry = await this.dependencies.journalEntries.findBySourceDocument('payment', payment.id);
    if (!entry) {
      return {
        ok: false,
        error: domainError('ENTRY_NOT_FOUND', 'El asiento del pago no existe.', true, { paymentId: payment.id }),
      };
    }

    const reversalEntry = await this.dependencies.journal.reverseEntry(ctx, {
      originalEntryId: entry.id,
      periodId: command.periodId,
      entryDate: command.reversalDate,
      reason: command.reason.trim(),
    });
    if (!reversalEntry.ok) return reversalEntry;

    await this.dependencies.movements.save({
      id: this.dependencies.createId(),
      accountId: payment.accountId,
      effectiveDate: command.reversalDate,
      amount: payment.amount,
      direction: 'IN',
      sourceDocumentType: 'payment_reversal',
      sourceDocumentId: payment.id,
      journalEntryId: reversalEntry.value.id,
      idempotencyKey: ctx.idempotencyKey,
      createdAt: ctx.now,
    });

    const applications = await this.dependencies.applications.findByPayment(payment.id);
    await this.dependencies.applications.markReversedByPayment(payment.id, ctx.now);

    for (const app of applications) {
      const obligation = await this.dependencies.obligations.findById(app.obligationId);
      if (!obligation) continue;

      const activeApps = await this.dependencies.applications.findByObligation(obligation.id);
      const totalMinor = sumAppliedMinor(activeApps.map(e => e.appliedAmount));
      const exigibleMinor = moneyToMinor(exigibleOf(obligation));

      const updated: Obligation = { ...obligation, status: statusAfterApplied(totalMinor, exigibleMinor) };
      await this.dependencies.obligations.update(updated);
    }

    const updatedPayment: Payment = { ...payment, status: 'REVERTIDO' };
    await this.dependencies.payments.update(updatedPayment);

    await this.dependencies.audit.record({
      entityType: 'payment',
      entityId: payment.id,
      action: 'PAYMENT_REVERSED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: command.reason.trim(),
    });

    return { ok: true, value: updatedPayment };
  }

  private async validateFundForPayment(
    command: RegisterPaymentCommand,
    accountId: string
  ): Promise<Result<ReserveFund>> {
    if (!this.dependencies.funds || !this.dependencies.fundMovements) {
      return {
        ok: false,
        error: domainError('FUND_NOT_FOUND', 'El pago desde fondo no esta disponible.', true),
      };
    }

    const fund = await this.dependencies.funds.findById(command.fundId as string);
    if (!fund) {
      return {
        ok: false,
        error: domainError('FUND_NOT_FOUND', 'El fondo no existe.', true, { fundId: command.fundId }),
      };
    }
    if (fund.status !== 'ACTIVO') {
      return {
        ok: false,
        error: domainError('INVALID_FUND_STATE', 'El fondo no esta activo.', true, {
          fundId: fund.id,
          status: fund.status,
        }),
      };
    }
    if (fund.accountId !== accountId) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'El fondo pertenece a otra cuenta.', true, {
          fundId: fund.id,
          accountId,
        }),
      };
    }
    if (fund.currency !== command.amount.currency) {
      return {
        ok: false,
        error: domainError('CURRENCY_MISMATCH', 'La moneda del fondo no coincide con la del pago.', true, {
          fundCurrency: fund.currency,
          amountCurrency: command.amount.currency,
        }),
      };
    }

    const movements = await this.dependencies.fundMovements.findByFund(fund.id);
    const balance = fundBalance(movements);
    if (moneyToMinor(command.amount) > balance) {
      return {
        ok: false,
        error: domainError('INSUFFICIENT_FUNDS', 'El fondo no tiene saldo suficiente.', true, {
          fundId: fund.id,
          balance: balance.toString(),
          amount: moneyToMinor(command.amount).toString(),
        }),
      };
    }

    return { ok: true, value: fund };
  }

  /**
   * Registra el descuento del fondo de forma idempotente (opción 2): si el
   * movimiento ya existe con la misma idempotency_key, no lo duplica. Se usa
   * tanto en el camino normal como en el reintento (completa lo que faltó).
   */
  private async recordFundWithdrawal(
    ctx: CommandContext,
    command: RegisterPaymentCommand,
    accountId: string,
    paymentId: string
  ): Promise<Result<void>> {
    if (!this.dependencies.fundMovements) {
      return {
        ok: false,
        error: domainError('FUND_NOT_FOUND', 'El pago desde fondo no esta disponible.', true),
      };
    }

    const existing = await this.dependencies.fundMovements.findByFundIdempotencyKey(ctx.idempotencyKey);
    if (existing) return { ok: true, value: undefined };

    const fund = await this.validateFundForPayment(command, accountId);
    if (!fund.ok) return fund;

    await this.dependencies.fundMovements.save({
      id: this.dependencies.createId(),
      fundId: fund.value.id,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      direction: 'OUT',
      sourceDocumentType: 'payment',
      sourceDocumentId: paymentId,
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    });

    return { ok: true, value: undefined };
  }
}
