import type { AccountMovementRepository } from '../domain/account-movements';
import type { AuditRecorder } from '../domain/audit';
import { minorToMoney } from '../domain/closings';
import { domainError } from '../domain/errors';
import type { JournalLineDraft } from '../domain/journal';
import { isCurrentAt } from '../domain/masters';
import { toMinor } from '../domain/money';
import { isPeriodOpen } from '../domain/periods';
import { pendingToLiquidate, type Tarjeta } from '../domain/tarjetas';
import type { AccountingPeriodRepository, JournalService } from './journal-service';
import type { MasterRepository } from './master-data-service';
import type { Authorizer } from './permission-service';
import type { CommandContext, Money, Result } from '../domain/types';

export type TarjetaVentaTipo = 'servicios' | 'productos';

export type RegisterVentaTarjetaCommand = {
  tipo: TarjetaVentaTipo;
  amount: Money;
  effectiveDate: string;
  periodId: string;
};

export type RegisterLiquidacionTarjetaCommand = {
  amount: Money;
  effectiveDate: string;
  periodId: string;
};

export type TarjetaRepository = {
  findAll(): Promise<Tarjeta[]>;
  findByIdempotencyKey(key: string): Promise<Tarjeta | null>;
  save(tarjeta: Tarjeta): Promise<Tarjeta>;
};

export type TarjetasServiceDependencies = {
  tarjetas: TarjetaRepository;
  movements: AccountMovementRepository;
  masters: MasterRepository;
  periods: AccountingPeriodRepository;
  journal: Pick<JournalService, 'postEntry'>;
  authorize: Authorizer;
  audit: AuditRecorder;
  createId: () => string;
  tarjetasLedgerAccountId: string;
  tarjetaLiquidacionAccountId: string;
  incomeLedgerAccounts: { servicios: string; productos: string };
};

export class TarjetasService {
  constructor(private readonly dependencies: TarjetasServiceDependencies) {}

  /** Saldo pendiente de liquidar (lo que la terminal te debe). */
  async pendingToLiquidate(): Promise<Money> {
    const all = await this.dependencies.tarjetas.findAll();
    return minorToMoney(pendingToLiquidate(all), 'ARS');
  }

  async registerVenta(
    ctx: CommandContext,
    command: RegisterVentaTarjetaCommand
  ): Promise<Result<Tarjeta>> {
    const authorized = await this.dependencies.authorize(ctx, 'REGISTER_DAILY_INCOME');
    if (!authorized.ok) return authorized;

    const previous = await this.dependencies.tarjetas.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) return { ok: true, value: previous };

    if (command.tipo !== 'servicios' && command.tipo !== 'productos') {
      return { ok: false, error: domainError('VALIDATION_FAILED', 'El tipo de venta debe ser servicios o productos.', true) };
    }
    if (command.effectiveDate.trim().length === 0 || command.periodId.trim().length === 0) {
      return { ok: false, error: domainError('MISSING_REQUIRED_FIELD', 'La fecha y el periodo son obligatorios.', true) };
    }
    const amountMinor = toMinor(command.amount);
    if (amountMinor <= 0n) {
      return { ok: false, error: domainError('VALIDATION_FAILED', 'El importe debe ser mayor a cero.', true) };
    }

    const period = await this.dependencies.periods.findById(command.periodId);
    if (!period) {
      return { ok: false, error: domainError('PERIOD_NOT_FOUND', 'El periodo contable no existe.', true, { periodId: command.periodId }) };
    }
    if (!isPeriodOpen(period)) {
      return { ok: false, error: domainError('PERIOD_CLOSED', 'El periodo contable no esta abierto.', true, { periodId: period.id }) };
    }

    const incomeLedger = this.dependencies.incomeLedgerAccounts[command.tipo];
    const zero: Money = { amount: '0.00', currency: command.amount.currency };
    const recordId = this.dependencies.createId();

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'tarjeta_venta',
      sourceDocumentId: recordId,
      description: 'Venta con tarjeta (por liquidar)',
      lines: [
        { ledgerAccountId: this.dependencies.tarjetasLedgerAccountId, debit: command.amount, credit: zero },
        { ledgerAccountId: incomeLedger, debit: zero, credit: command.amount },
      ] as JournalLineDraft[],
    });
    if (!entryResult.ok) return entryResult;

    const record: Tarjeta = {
      id: recordId,
      kind: 'VENTA',
      accountId: null,
      resultLineCode: command.tipo,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      status: 'CONFIRMADO',
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };
    await this.dependencies.tarjetas.save(record);
    await this.dependencies.audit.record({
      entityType: 'tarjeta',
      entityId: record.id,
      action: 'TARJETA_VENTA',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: record };
  }

  async registerLiquidacion(
    ctx: CommandContext,
    command: RegisterLiquidacionTarjetaCommand
  ): Promise<Result<Tarjeta>> {
    const authorized = await this.dependencies.authorize(ctx, 'REGISTER_DAILY_INCOME');
    if (!authorized.ok) return authorized;

    const previous = await this.dependencies.tarjetas.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) return { ok: true, value: previous };

    if (command.effectiveDate.trim().length === 0 || command.periodId.trim().length === 0) {
      return { ok: false, error: domainError('MISSING_REQUIRED_FIELD', 'Faltan campos obligatorios.', true) };
    }
    const amountMinor = toMinor(command.amount);
    if (amountMinor <= 0n) {
      return { ok: false, error: domainError('VALIDATION_FAILED', 'El importe debe ser mayor a cero.', true) };
    }

    const account = await this.dependencies.masters.findById('ACCOUNT', this.dependencies.tarjetaLiquidacionAccountId);
    if (!account || account.entityType !== 'ACCOUNT') {
      return { ok: false, error: domainError('MASTER_NOT_FOUND', 'La cuenta no existe.', true, { accountId: this.dependencies.tarjetaLiquidacionAccountId }) };
    }
    if (account.ownership !== 'PROPIA' || !account.isAvailable || !isCurrentAt(account, ctx.now)) {
      return { ok: false, error: domainError('ACCOUNT_NOT_AVAILABLE', 'La cuenta no esta disponible.', true, { accountId: account.id }) };
    }

    const period = await this.dependencies.periods.findById(command.periodId);
    if (!period) {
      return { ok: false, error: domainError('PERIOD_NOT_FOUND', 'El periodo contable no existe.', true, { periodId: command.periodId }) };
    }
    if (!isPeriodOpen(period)) {
      return { ok: false, error: domainError('PERIOD_CLOSED', 'El periodo contable no esta abierto.', true, { periodId: period.id }) };
    }

    const all = await this.dependencies.tarjetas.findAll();
    const pendingMinor = pendingToLiquidate(all);
    if (amountMinor > pendingMinor) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'La liquidación supera el saldo pendiente a liquidar.', true, {
          pending: pendingMinor.toString(),
        }),
      };
    }

    const zero: Money = { amount: '0.00', currency: command.amount.currency };
    const recordId = this.dependencies.createId();

    const entryResult = await this.dependencies.journal.postEntry(ctx, {
      periodId: period.id,
      entryDate: command.effectiveDate,
      sourceDocumentType: 'tarjeta_liquidacion',
      sourceDocumentId: recordId,
      description: 'Liquidación de tarjetas',
      lines: [
        { ledgerAccountId: account.ledgerAccountId, debit: command.amount, credit: zero },
        { ledgerAccountId: this.dependencies.tarjetasLedgerAccountId, debit: zero, credit: command.amount },
      ] as JournalLineDraft[],
    });
    if (!entryResult.ok) return entryResult;

    await this.dependencies.movements.save({
      id: this.dependencies.createId(),
      accountId: account.id,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      direction: 'IN',
      sourceDocumentType: 'tarjeta_liquidacion',
      sourceDocumentId: recordId,
      journalEntryId: entryResult.value.id,
      idempotencyKey: ctx.idempotencyKey,
      createdAt: ctx.now,
    });

    const record: Tarjeta = {
      id: recordId,
      kind: 'LIQUIDACION',
      accountId: account.id,
      resultLineCode: null,
      effectiveDate: command.effectiveDate,
      amount: command.amount,
      status: 'CONFIRMADO',
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };
    await this.dependencies.tarjetas.save(record);
    await this.dependencies.audit.record({
      entityType: 'tarjeta',
      entityId: record.id,
      action: 'TARJETA_LIQUIDACION',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
    });

    return { ok: true, value: record };
  }
}
