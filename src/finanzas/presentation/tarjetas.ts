import type { RegisterLiquidacionTarjetaCommand, RegisterVentaTarjetaCommand } from '../application/tarjetas-service';
import { isPeriodOpen } from '../domain/periods';
import type { Currency } from '../domain/types';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

function statusFor(errorCode: string): number {
  return errorCode === 'PERMISSION_DENIED' ? 403 : 400;
}

/** Datos para la pantalla: pendiente de liquidar, registros y cuentas/periodos. */
export async function handleTarjetas(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'VIEW_BALANCES');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const [accounts, allPeriods, records, pending] = await Promise.all([
    container.masters.findAll('ACCOUNT'),
    container.periods.findAll(),
    container.tarjetasRepo.findAll(),
    container.tarjetas.pendingToLiquidate(),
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

/** Registra una venta con tarjeta (ingreso + "tarjetas a liquidar"). */
export async function handleRegistrarVenta(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const currency: Currency = b.currency === 'USD' ? 'USD' : 'ARS';
  const command: RegisterVentaTarjetaCommand = {
    tipo: b.tipo === 'productos' ? 'productos' : 'servicios',
    amount: { amount: String(b.amount ?? ''), currency },
    effectiveDate: String(b.effectiveDate ?? ''),
    periodId: String(b.periodId ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.tarjetas.registerVenta(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { venta: result.value });
}

/** Registra una liquidación de tarjetas (la plata entra al banco). */
export async function handleRegistrarLiquidacion(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const currency: Currency = b.currency === 'USD' ? 'USD' : 'ARS';
  const command: RegisterLiquidacionTarjetaCommand = {
    accountId: String(b.accountId ?? ''),
    amount: { amount: String(b.amount ?? ''), currency },
    effectiveDate: String(b.effectiveDate ?? ''),
    periodId: String(b.periodId ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.tarjetas.registerLiquidacion(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { liquidacion: result.value });
}
