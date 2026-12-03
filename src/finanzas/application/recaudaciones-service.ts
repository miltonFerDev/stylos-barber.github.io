import type { AccountMovementRepository } from '../domain/account-movements';
import type { AuditRecorder } from '../domain/audit';
import { domainError } from '../domain/errors';
import type { JournalLineDraft } from '../domain/journal';
import { isCurrentAt } from '../domain/masters';
import { toMinor } from '../domain/money';
import { isPeriodOpen } from '../domain/periods';
import { pendingToRender, splitRecaudacion, type Recaudacion } from '../domain/recaudaciones';
import { minorToMoney } from '../domain/closings';
import type { AccountingPeriodRepository, JournalService } from './journal-service';
import type { MasterRepository } from './master-data-service';
import type { Authorizer } from './permission-service';
import type { CommandContext, Money, Result } from '../domain/types';

export type RegisterRecaudacionCommand = {
  accountId: string;
  amount: Money;
  effectiveDate: string;
  periodId: string;
};

export type RegisterRendicionCommand = {
  accountId: string;
  amount: Money;
  effectiveDate: string;
  periodId: string;
};

export type RecaudacionRepository = {
  findAll(): Promise<Recaudacion[]>;
  findByIdempotencyKey(key: string): Promise<Recaudacion | null>;
  save(recaudacion: Recaudacion): Promise<Recaudacion>;
};

export type RecaudacionesServiceDependencies = {
  recaudaciones: RecaudacionRepository;
  movements: AccountMovementRepository;
  masters: MasterRepository;
  periods: AccountingPeriodRepository;
  journal: Pick<JournalService, 'postEntry'>;
  authorize: Authorizer;
  audit: AuditRecorder;
  createId: () => string;
  recaudacionLedgerAccounts: { payable: string; commission: string };
};

export class RecaudacionesService {
  constructor(private readonly dependencies: RecaudacionesServiceDependencies) {}

  /** Saldo pendiente de rendir a la municipalidad. */
  async pendingToRender(): Promise<Money> {
    const all = await this.dependencies.recaudaciones.findAll();
    return minorToMoney(pendingToRender(all), 'ARS');
  }

  async registerRecaudacion(
    ctx: CommandContext,
    command: RegisterRecaudacionCommand
  ): Promise<Result<Recaudacion>> {
    const authorized = await this.dependencies.authorize(ctx, 'REGISTER_DAILY_INCOME');
    if (!authorized.ok) return authorized;

    const previous = await this.dependencies.recaudaciones.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) return { ok: true, value: previous };

    const { account, period, amount } = await this.validateCommon(ctx, command.accountId, command.effectiveDate, command.periodId, command.amount);
    if (!account.ok) return account;
    if (!period.ok) return period;
    if (!amount.ok) return amount;

    const split = splitRecaudacion(amount.value);
    const zero: Money = { amount: '0.00', currency: amount.value.currency };
    const recordId = this.dependencies.createId();

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.value.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'recaudacion',
      sourceDocumentId: recordId,
      description: 'Recaudación estacionamiento medido',
      lines: [
        { ledgerAccountId: account.value.ledgerAccountId, debit: amount.value, credit: zero },
        { ledgerAccountId: this.dependencies.recaudacionLedgerAccounts.payable, debit: zero, credit: split.payable },
        { ledgerAccountId: this.dependencies.recaudacionLedgerAccounts.commission, debit: zero, credit: split.commission },
      ] as JournalLineDraft[],
    });
    if (!entryResult.ok) return entryResult;

    await this.dependencies.movements.save({
      id: this.dependencies.createId(),
      accountId: account.value.id,
      effectiveDate: command.effectiveDate,
      amount: amount.value,
      direction: 'IN',
      sourceDocumentType: 'recaudacion',
      sourceDocumentId: recordId,
      journalEntryId: entryResult.value.id,
      idempotencyKey: ctx.idempotencyKey,
      createdAt: ctx.now,
    });

    const record: Recaudacion = {
      id: recordId,
      accountId: account.value.id,
      effectiveDate: command.effectiveDate,
      amount: amount.value,
      kind: 'RECAUDACION',
      status: 'CONFIRMADO',
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };
    await this.dependencies.recaudaciones.save(record);
    await this.dependencies.audit.record({
      entityType: 'recaudacion',
      entityId: record.id,
      action: 'RECAUDACION_REGISTERED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: record };
  }

  async registerRendicion(
    ctx: CommandContext,
    command: RegisterRendicionCommand
  ): Promise<Result<Recaudacion>> {
    const authorized = await this.dependencies.authorize(ctx, 'REGISTER_DAILY_INCOME');
    if (!authorized.ok) return authorized;

    const previous = await this.dependencies.recaudaciones.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) return { ok: true, value: previous };

    const { account, period, amount } = await this.validateCommon(ctx, command.accountId, command.effectiveDate, command.periodId, command.amount);
    if (!account.ok) return account;
    if (!period.ok) return period;
    if (!amount.ok) return amount;

    const all = await this.dependencies.recaudaciones.findAll();
    const pendingMinor = pendingToRender(all);
    if (toMinor(amount.value) > pendingMinor) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'La rendición supera el saldo pendiente a rendir.', true, {
          pending: pendingMinor.toString(),
        }),
      };
    }

    const zero: Money = { amount: '0.00', currency: amount.value.currency };
    const recordId = this.dependencies.createId();

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.value.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'rendicion',
      sourceDocumentId: recordId,
      description: 'Rendición estacionamiento medido a la municipalidad',
      lines: [
        { ledgerAccountId: this.dependencies.recaudacionLedgerAccounts.payable, debit: amount.value, credit: zero },
        { ledgerAccountId: account.value.ledgerAccountId, debit: zero, credit: amount.value },
      ] as JournalLineDraft[],
    });
    if (!entryResult.ok) return entryResult;

    await this.dependencies.movements.save({
      id: this.dependencies.createId(),
      accountId: account.value.id,
      effectiveDate: command.effectiveDate,
      amount: amount.value,
      direction: 'OUT',
      sourceDocumentType: 'rendicion',
      sourceDocumentId: recordId,
      journalEntryId: entryResult.value.id,
      idempotencyKey: ctx.idempotencyKey,
      createdAt: ctx.now,
    });

    const record: Recaudacion = {
      id: recordId,
      accountId: account.value.id,
      effectiveDate: command.effectiveDate,
      amount: amount.value,
      kind: 'RENDICION',
      status: 'CONFIRMADO',
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };
    await this.dependencies.recaudaciones.save(record);
    await this.dependencies.audit.record({
      entityType: 'recaudacion',
      entityId: record.id,
      action: 'RENDICION_REGISTERED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: record };
  }

  private async validateCommon(
    ctx: CommandContext,
    accountId: string,
    effectiveDate: string,
    periodId: string,
    amount: Money
  ): Promise<{
    account: Result<{ id: string; ledgerAccountId: string }>;
    period: Result<{ id: string }>;
    amount: Result<Money>;
  }> {
    if (accountId.trim().length === 0 || effectiveDate.trim().length === 0 || periodId.trim().length === 0) {
      return {
        account: { ok: false, error: domainError('MISSING_REQUIRED_FIELD', 'Faltan campos obligatorios.', true) },
        period: { ok: true, value: { id: '' } },
        amount: { ok: true, value: amount },
      };
    }

    const amountMinor = toMinor(amount);
    if (amountMinor <= 0n) {
      return {
        account: { ok: true, value: { id: '', ledgerAccountId: '' } },
        period: { ok: true, value: { id: '' } },
        amount: { ok: false, error: domainError('VALIDATION_FAILED', 'El importe debe ser mayor a cero.', true) },
      };
    }

    const account = await this.dependencies.masters.findById('ACCOUNT', accountId);
    if (!account || account.entityType !== 'ACCOUNT') {
      return {
        account: { ok: false, error: domainError('MASTER_NOT_FOUND', 'La cuenta no existe.', true, { accountId }) },
        period: { ok: true, value: { id: '' } },
        amount: { ok: true, value: amount },
      };
    }
    if (account.ownership !== 'PROPIA' || !account.isAvailable || !isCurrentAt(account, ctx.now)) {
      return {
        account: { ok: false, error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta no esta disponible.', true, { accountId: account.id }) },
        period: { ok: true, value: { id: '' } },
        amount: { ok: true, value: amount },
      };
    }

    const period = await this.dependencies.periods.findById(periodId);
    if (!period) {
      return {
        account: { ok: true, value: { id: account.id, ledgerAccountId: account.ledgerAccountId } },
        period: { ok: false, error: domainError('PERIOD_NOT_FOUND', 'El periodo contable no existe.', true, { periodId }) },
        amount: { ok: true, value: amount },
      };
    }
    if (!isPeriodOpen(period)) {
      return {
        account: { ok: true, value: { id: account.id, ledgerAccountId: account.ledgerAccountId } },
        period: { ok: false, error: domainError('PERIOD_CLOSED', 'El periodo contable no esta abierto.', true, { periodId: period.id }) },
        amount: { ok: true, value: amount },
      };
    }

    return {
      account: { ok: true, value: { id: account.id, ledgerAccountId: account.ledgerAccountId } },
      period: { ok: true, value: { id: period.id } },
      amount: { ok: true, value: amount },
    };
  }
}
