import type { AccountMovementRepository } from '../domain/account-movements';
import { domainError } from '../domain/errors';
import { isCurrentAt } from '../domain/masters';
import { isValidMoneyAmount, toMinor } from '../domain/money';
import { buildOpeningEntry } from '../domain/opening';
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
};

export type OpeningResult = {
  entryId: string | null;
  totalMinor: bigint;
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
}
