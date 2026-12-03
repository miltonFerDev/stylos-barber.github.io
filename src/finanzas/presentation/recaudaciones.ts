import type { RegisterRecaudacionCommand, RegisterRendicionCommand } from '../application/recaudaciones-service';
import { isPeriodOpen } from '../domain/periods';
import type { Currency } from '../domain/types';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

function statusFor(errorCode: string): number {
  return errorCode === 'PERMISSION_DENIED' ? 403 : 400;
}

/** Datos para la pantalla: pendiente de rendir, registros y cuentas/periodos. */
export async function handleRecaudaciones(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'VIEW_BALANCES');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const [accounts, allPeriods, records, pending] = await Promise.all([
    container.masters.findAll('ACCOUNT'),
    container.periods.findAll(),
    container.recaudacionesRepo.findAll(),
    container.recaudaciones.pendingToRender(),
  ]);

  const propias = accounts
    .filter((m) => m.entityType === 'ACCOUNT')
    .filter((a) => a.ownership === 'PROPIA' && a.isAvailable)
    .map((a) => ({ id: a.id, name: a.name, currency: a.currency }));

  return json(200, {
    accounts: propias,
    periods: allPeriods.filter(isPeriodOpen),
    pending,
    records: records.filter((r) => r.status === 'CONFIRMADO'),
  });
}

/** Registra una recaudación (90% a rendir, 10% comisión). */
export async function handleRegistrarRecaudacion(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const currency: Currency = b.currency === 'USD' ? 'USD' : 'ARS';
  const command: RegisterRecaudacionCommand = {
    accountId: String(b.accountId ?? ''),
    amount: { amount: String(b.amount ?? ''), currency },
    effectiveDate: String(b.effectiveDate ?? ''),
    periodId: String(b.periodId ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.recaudaciones.registerRecaudacion(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { recaudacion: result.value });
}

/** Registra una rendición a la municipalidad (paga el pasivo acumulado). */
export async function handleRegistrarRendicion(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const currency: Currency = b.currency === 'USD' ? 'USD' : 'ARS';
  const command: RegisterRendicionCommand = {
    accountId: String(b.accountId ?? ''),
    amount: { amount: String(b.amount ?? ''), currency },
    effectiveDate: String(b.effectiveDate ?? ''),
    periodId: String(b.periodId ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.recaudaciones.registerRendicion(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { rendicion: result.value });
}
