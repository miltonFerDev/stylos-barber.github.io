import type { AdjustBalanceCommand, RegisterOpeningBalancesCommand } from '../application/opening-service';
import { minorToMoney } from '../domain/closings';
import { toMinor } from '../domain/money';
import { isPeriodOpen } from '../domain/periods';
import type { Currency } from '../domain/types';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

function statusFor(errorCode: string): number {
  return errorCode === 'PERMISSION_DENIED' ? 403 : 400;
}

/**
 * Datos para la configuración inicial: flag de inicialización, cuentas PROPIAS
 * disponibles (para saldos) y períodos abiertos.
 */
export async function handleSetup(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'VIEW_BALANCES');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  // Mantiene el calendario al día: crea el período del mes actual si falta.
  await container.periodsService.ensureCurrentPeriod(ctx);

  const [accounts, allPeriods, initialized] = await Promise.all([
    container.masters.findAll('ACCOUNT'),
    container.periods.findAll(),
    container.appSettings.isInitialized(),
  ]);

  const propias = accounts
    .filter((m) => m.entityType === 'ACCOUNT')
    .filter((a) => a.ownership === 'PROPIA' && a.isAvailable);

  return json(200, { initialized, accounts: propias, periods: allPeriods.filter(isPeriodOpen) });
}

/**
 * Registra los saldos iniciales (asiento de apertura) y marca la app como configurada.
 */
export async function handleOpening(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const currency: Currency = 'ARS';
  const rawBalances = Array.isArray(b.balances)
    ? (b.balances as Array<{ accountId?: unknown; amount?: unknown }>)
    : [];

  const command: RegisterOpeningBalancesCommand = {
    openingDate: String(b.openingDate ?? ''),
    periodId: String(b.periodId ?? ''),
    balances: rawBalances.map((x) => ({
      accountId: String(x.accountId ?? ''),
      amount: { amount: String(x.amount ?? '').trim(), currency },
    })),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.opening.registerOpeningBalances(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }

  return json(201, { opening: result.value });
}

/**
 * Lista las cuentas PROPIAS disponibles con su saldo total, lo apartado y lo
 * disponible (para poder corregir un saldo inicial). Reutiliza el reporte de
 * disponibilidad; el total se calcula como disponible + apartado.
 */
export async function handleCuentas(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'VIEW_BALANCES');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  await container.periodsService.ensureCurrentPeriod(ctx);

  const [report, allPeriods] = await Promise.all([
    container.reports.availabilityReport(ctx),
    container.periods.findAll(),
  ]);
  if (!report.ok) {
    return json(statusFor(report.error.code), { error: report.error.code, message: report.error.message });
  }

  const accounts = report.value.lines
    .filter((l) => l.ownership === 'PROPIA' && l.isAvailable)
    .map((l) => {
      const totalMinor = toMinor(l.balance) + toMinor(l.reserved);
      return {
        id: l.accountId,
        name: l.name,
        currency: l.currency,
        total: minorToMoney(totalMinor, l.currency),
        reserved: l.reserved,
        available: l.balance,
      };
    });

  return json(200, { accounts, periods: allPeriods.filter(isPeriodOpen) });
}

/**
 * Ajusta el saldo de una cuenta (sumar o restar) contra capital, para corregir
 * un saldo inicial sin resetear. Delega en OpeningService.adjustBalance.
 */
export async function handleAjustarSaldo(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const currency: Currency = b.currency === 'USD' ? 'USD' : 'ARS';
  const command: AdjustBalanceCommand = {
    accountId: String(b.accountId ?? ''),
    amount: { amount: String(b.amount ?? '').trim(), currency },
    direction: b.direction === 'OUT' ? 'OUT' : 'IN',
    effectiveDate: String(b.effectiveDate ?? ''),
    periodId: String(b.periodId ?? ''),
    reason: String(b.reason ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.opening.adjustBalance(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }

  return json(201, { adjustment: result.value });
}
