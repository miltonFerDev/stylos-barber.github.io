import type { AuditRecorder } from '../domain/audit';
import { domainError } from '../domain/errors';
import { isCurrentAt } from '../domain/masters';
import { moneyToMinorUnits } from '../domain/money';
import { validatePositiveAmount } from '../domain/obligations';
import {
  fundBalance,
  isValidFundCurrency,
  type ReserveFund,
  type ReserveFundMovement,
} from '../domain/reserve-funds';
import type { MasterRepository } from './master-data-service';
import type { Authorizer } from './permission-service';
import type { CommandContext, Money, Result } from '../domain/types';

export type CreateFundCommand = {
  name: string;
  accountId: string;
  currency: Money['currency'];
};

export type MoveFundCommand = {
  fundId: string;
  amount: Money;
  effectiveDate: string;
};

export type AnnulFundCommand = {
  fundId: string;
};

export type ReserveFundRepository = {
  findById(id: string): Promise<ReserveFund | null>;
  findAll(): Promise<ReserveFund[]>;
  save(fund: ReserveFund): Promise<ReserveFund>;
  update(fund: ReserveFund): Promise<ReserveFund>;
};

export type ReserveFundMovementRepository = {
  findByFund(fundId: string): Promise<ReserveFundMovement[]>;
  findAll(): Promise<ReserveFundMovement[]>;
  findByFundIdempotencyKey(key: string): Promise<ReserveFundMovement | null>;
  save(movement: ReserveFundMovement): Promise<ReserveFundMovement>;
};

export type ReserveFundsServiceDependencies = {
  funds: ReserveFundRepository;
  movements: ReserveFundMovementRepository;
  masters: MasterRepository;
  authorize: Authorizer;
  audit: AuditRecorder;
  createId: () => string;
};

export class ReserveFundsService {
  constructor(private readonly dependencies: ReserveFundsServiceDependencies) {}

  async createFund(ctx: CommandContext, command: CreateFundCommand): Promise<Result<ReserveFund>> {
    const authorized = await this.dependencies.authorize(ctx, 'MANAGE_RESERVE_FUNDS');
    if (!authorized.ok) return authorized;

    const name = command.name.trim();
    if (name.length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'El nombre del fondo es obligatorio.', true, {
          field: 'name',
        }),
      };
    }
    if (!isValidFundCurrency(command.currency)) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'La moneda del fondo debe ser ARS o USD.', true, {
          currency: command.currency,
        }),
      };
    }

    const account = await this.dependencies.masters.findById('ACCOUNT', command.accountId);
    if (!account || account.entityType !== 'ACCOUNT') {
      return {
        ok: false,
        error: domainError('MASTER_NOT_FOUND', 'La cuenta del fondo no existe.', true, {
          accountId: command.accountId,
        }),
      };
    }
    if (account.ownership !== 'PROPIA' || !isCurrentAt(account, ctx.now)) {
      return {
        ok: false,
        error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta no esta disponible para fondos.', true, {
          accountId: account.id,
        }),
      };
    }

    const fund: ReserveFund = {
      id: this.dependencies.createId(),
      accountId: account.id,
      name,
      currency: command.currency,
      status: 'ACTIVO',
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };

    await this.dependencies.funds.save(fund);
    await this.dependencies.audit.record({
      entityType: 'reserve_fund',
      entityId: fund.id,
      action: 'FUND_CREATED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: fund };
  }

  async deposit(ctx: CommandContext, command: MoveFundCommand): Promise<Result<ReserveFund>> {
    return this.move(ctx, command, 'IN', 'FUND_DEPOSIT');
  }

  async withdraw(ctx: CommandContext, command: MoveFundCommand): Promise<Result<ReserveFund>> {
    return this.move(ctx, command, 'OUT', 'FUND_WITHDRAW');
  }

  async annul(ctx: CommandContext, command: AnnulFundCommand): Promise<Result<ReserveFund>> {
    const authorized = await this.dependencies.authorize(ctx, 'MANAGE_RESERVE_FUNDS');
    if (!authorized.ok) return authorized;

    const fund = await this.dependencies.funds.findById(command.fundId);
    if (!fund) {
      return {
        ok: false,
        error: domainError('FUND_NOT_FOUND', 'El fondo no existe.', true, { fundId: command.fundId }),
      };
    }
    if (fund.status !== 'ACTIVO') {
      return {
        ok: false,
        error: domainError('INVALID_FUND_STATE', 'El fondo no se puede anular en su estado actual.', true, {
          fundId: fund.id,
          status: fund.status,
        }),
      };
    }

    const movements = await this.dependencies.movements.findByFund(fund.id);
    if (fundBalance(movements) !== 0n) {
      return {
        ok: false,
        error: domainError('FUND_NOT_EMPTY', 'Solo se puede anular un fondo con saldo cero.', true, {
          fundId: fund.id,
        }),
      };
    }

    const updated: ReserveFund = { ...fund, status: 'ANULADO' };
    await this.dependencies.funds.update(updated);
    await this.dependencies.audit.record({
      entityType: 'reserve_fund',
      entityId: fund.id,
      action: 'FUND_ANNULLED',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: updated };
  }

  private async move(
    ctx: CommandContext,
    command: MoveFundCommand,
    direction: ReserveFundMovement['direction'],
    action: 'FUND_DEPOSIT' | 'FUND_WITHDRAW'
  ): Promise<Result<ReserveFund>> {
    const authorized = await this.dependencies.authorize(ctx, 'MANAGE_RESERVE_FUNDS');
    if (!authorized.ok) return authorized;

    // Idempotencia: reintento con la misma clave devuelve el fondo sin duplicar.
    const previous = await this.dependencies.movements.findByFundIdempotencyKey(ctx.idempotencyKey);
    if (previous) {
      const fund = await this.dependencies.funds.findById(previous.fundId);
      if (fund) return { ok: true, value: fund };
    }

    const fund = await this.dependencies.funds.findById(command.fundId);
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

    const amount = validatePositiveAmount(command.amount);
    if (!amount.ok) return amount;
    if (command.amount.currency !== fund.currency) {
      return {
        ok: false,
        error: domainError('CURRENCY_MISMATCH', 'La moneda del movimiento no coincide con la del fondo.', true, {
          fundCurrency: fund.currency,
          amountCurrency: command.amount.currency,
        }),
      };
    }
    if (command.effectiveDate.trim().length === 0) {
      return {
        ok: false,
        error: domainError('MISSING_REQUIRED_FIELD', 'La fecha del movimiento es obligatoria.', true, {
          field: 'effectiveDate',
        }),
      };
    }

    const movements = await this.dependencies.movements.findByFund(fund.id);
    const balance = fundBalance(movements);

    if (direction === 'OUT') {
      const amountMinor = moneyToMinorUnits(command.amount);
      const minor = amountMinor.ok ? amountMinor.value : 0n;
      if (minor > balance) {
        return {
          ok: false,
          error: domainError('INSUFFICIENT_FUNDS', 'El fondo no tiene saldo suficiente.', true, {
            fundId: fund.id,
            balance: balance.toString(),
            amount: minor.toString(),
          }),
        };
      }
    }

    const movement: ReserveFundMovement = {
      id: this.dependencies.createId(),
      fundId: fund.id,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      direction,
      sourceDocumentType: 'manual',
      sourceDocumentId: null,
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };

    await this.dependencies.movements.save(movement);
    await this.dependencies.audit.record({
      entityType: 'reserve_fund',
      entityId: fund.id,
      action,
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: fund };
  }
}
