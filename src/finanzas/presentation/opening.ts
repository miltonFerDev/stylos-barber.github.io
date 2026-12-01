import type { RegisterOpeningBalancesCommand } from '../application/opening-service';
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
