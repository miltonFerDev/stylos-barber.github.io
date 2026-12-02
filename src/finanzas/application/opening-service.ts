import type { AccountMovementRepository } from '../domain/account-movements';
import type { AuditRecorder } from '../domain/audit';
import { domainError } from '../domain/errors';
import { isCurrentAt } from '../domain/masters';
import { isValidMoneyAmount, toMinor } from '../domain/money';
import { buildBalanceAdjustmentEntry, buildOpeningEntry } from '../domain/opening';
import { isPeriodOpen } from '../domain/periods';
import type { CommandContext, Currency, Money, Result } from '../domain/types';
import type { AccountingPeriodRepository, JournalService } from './journal-service';
import type { MasterRepository } from './master-data-service';
import type { Authorizer } from './permission-service';

export type RegisterOpeningBalancesCommand = {
  openingDate: string;
  periodId: string;
  balances: Array<{ accountId: string; amount: Money }>;
};

export type OpeningServiceDependencies = {
  masters: MasterRepository;
  movements: AccountMovementRepository;
  periods: AccountingPeriodRepository;
  journal: Pick<JournalService, 'postEntry'>;
  authorize: Authorizer;
  createId: () => string;
  capitalLedgerAccountId: string;
  markInitialized: () => Promise<void>;
  audit: AuditRecorder;
};

export type OpeningResult = {
  entryId: string | null;
  totalMinor: bigint;
};

export type AdjustBalanceCommand = {
  accountId: string;
  amount: Money;
  direction: 'IN' | 'OUT';
  effectiveDate: string;
  periodId: string;
  reason: string;
};

export type AdjustBalanceResult = {
  entryId: string;
  movementId: string;
};

const OPENING_SOURCE_ID = 'apertura-inicial';

export class OpeningService {
  constructor(private readonly dependencies: OpeningServiceDependencies) {}

  async registerOpeningBalances(
    ctx: CommandContext,
    command: RegisterOpeningBalancesCommand
  ): Promise<Result<OpeningResult>> {
    const authorized = await this.dependencies.authorize(ctx, 'INITIALIZE_APP');
    if (!authorized.ok) return authorized;

    if (command.openingDate.trim().length === 0 || command.periodId.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'La fecha y el periodo son obligatorios.', true),
      };
    }

    const period = await this.dependencies.periods.findById(command.periodId);
    if (!period) {
      return { ok: false, error: domainError('PERIOD_NOT_FOUND', 'El periodo contable no existe.', true) };
    }
    if (!isPeriodOpen(period)) {
      return { ok: false, error: domainError('PERIOD_CLOSED', 'El periodo contable no esta abierto.', true) };
    }

    const currency: Currency = 'ARS';
    const inputs: Array<{ accountId: string; ledgerAccountId: string; amount: Money }> = [];

    for (const balance of command.balances) {
      const amount = String(balance.amount?.amount ?? '').trim();
      if (amount === '') continue; // vacío = 0, no genera línea ni movimiento

      if (!isValidMoneyAmount(amount)) {
        return {
          ok: false,
          error: domainError('VALIDATION_FAILED', 'Uno de los saldos iniciales es invalido.', true, {
            accountId: balance.accountId,
          }),
        };
      }
      if (toMinor({ amount, currency }) <= 0n) continue;

      const account = await this.dependencies.masters.findById('ACCOUNT', balance.accountId);
      if (!account || account.entityType !== 'ACCOUNT') {
        return {
          ok: false,
          error: domainError('MASTER_NOT_FOUND', 'La cuenta no existe.', true, { accountId: balance.accountId }),
        };
      }
      if (account.ownership !== 'PROPIA' || !account.isAvailable || !isCurrentAt(account, ctx.now)) {
        return {
          ok: false,
          error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta no esta disponible.', true, { accountId: account.id }),
        };
      }

      inputs.push({
        accountId: account.id,
        ledgerAccountId: account.ledgerAccountId,
        amount: { amount, currency },
      });
    }

    const plan = buildOpeningEntry(
      inputs.map(({ ledgerAccountId, amount }) => ({ ledgerAccountId, amount })),
      this.dependencies.capitalLedgerAccountId,
      currency
    );

    if (plan.totalMinor > 0n) {
      const entryResult = await this.dependencies.journal.postEntry(ctx, {
        periodId: period.id,
        entryDate: command.openingDate,
        sourceDocumentType: 'opening_balance',
        sourceDocumentId: OPENING_SOURCE_ID,
        description: 'Apertura inicial de saldos',
        lines: plan.lines,
      });
      if (!entryResult.ok) return entryResult;

      for (const input of inputs) {
        await this.dependencies.movements.save({
          id: this.dependencies.createId(),
          accountId: input.accountId,
          effectiveDate: command.openingDate,
          amount: input.amount,
          direction: 'IN',
          sourceDocumentType: 'opening_balance',
          sourceDocumentId: OPENING_SOURCE_ID,
          journalEntryId: entryResult.value.id,
          idempotencyKey: `${ctx.idempotencyKey}:${input.accountId}`,
          createdAt: ctx.now,
        });
      }
    }

    await this.dependencies.markInitialized();

    return {
      ok: true,
      value: { entryId: plan.totalMinor > 0n ? OPENING_SOURCE_ID : null, totalMinor: plan.totalMinor },
    };
  }

  /**
   * Ajuste de saldo de una sola cuenta (sumar o restar), contra capital.
   * Sirve para corregir un saldo inicial mal cargado sin resetear la app.
   */
  async adjustBalance(ctx: CommandContext, command: AdjustBalanceCommand): Promise<Result<AdjustBalanceResult>> {
    const authorized = await this.dependencies.authorize(ctx, 'ADJUST_BALANCE');
    if (!authorized.ok) return authorized;

    if (command.effectiveDate.trim().length === 0 || command.periodId.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'La fecha y el periodo son obligatorios.', true),
      };
    }
    if (command.reason.trim().length === 0) {
      return { ok: false, error: domainError('MISSING_REASON', 'El ajuste requiere un motivo.', true) };
    }

    const amountText = String(command.amount?.amount ?? '').trim();
    if (!isValidMoneyAmount(amountText)) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'El importe del ajuste es invalido.', true),
      };
    }
    if (toMinor({ amount: amountText, currency: command.amount.currency }) <= 0n) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'El importe del ajuste debe ser mayor a cero.', true),
      };
    }

    const account = await this.dependencies.masters.findById('ACCOUNT', command.accountId);
    if (!account || account.entityType !== 'ACCOUNT') {
      return {
        ok: false,
        error: domainError('MASTER_NOT_FOUND', 'La cuenta no existe.', true, { accountId: command.accountId }),
      };
    }
    if (account.ownership !== 'PROPIA' || !account.isAvailable || !isCurrentAt(account, ctx.now)) {
      return {
        ok: false,
        error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta no esta disponible.', true, { accountId: account.id }),
      };
    }
    if (command.amount.currency !== account.currency) {
      return {
        ok: false,
        error: domainError('CURRENCY_MISMATCH', 'La moneda del ajuste no coincide con la de la cuenta.', true, {
          accountCurrency: account.currency,
          amountCurrency: command.amount.currency,
        }),
      };
    }

    const period = await this.dependencies.periods.findById(command.periodId);
    if (!period) {
      return { ok: false, error: domainError('PERIOD_NOT_FOUND', 'El periodo contable no existe.', true, { periodId: command.periodId }) };
    }
    if (!isPeriodOpen(period)) {
      return { ok: false, error: domainError('PERIOD_CLOSED', 'El periodo contable no esta abierto.', true, { periodId: period.id }) };
    }

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'balance_adjustment',
      sourceDocumentId: command.accountId,
      description: `Ajuste de saldo: ${command.reason.trim()}`,
      lines: buildBalanceAdjustmentEntry(
        account.ledgerAccountId,
        command.direction,
        command.amount,
        this.dependencies.capitalLedgerAccountId
      ),
    });
    if (!entryResult.ok) return entryResult;

    const movement = await this.dependencies.movements.save({
      id: this.dependencies.createId(),
      accountId: account.id,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      direction: command.direction,
      sourceDocumentType: 'balance_adjustment',
      sourceDocumentId: entryResult.value.id,
      journalEntryId: entryResult.value.id,
      idempotencyKey: ctx.idempotencyKey,
      createdAt: ctx.now,
    });

    await this.dependencies.audit.record({
      entityType: 'account',
      entityId: account.id,
      action: 'BALANCE_ADJUSTED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: command.reason.trim(),
    });

    return { ok: true, value: { entryId: entryResult.value.id, movementId: movement.id } };
  }
}
