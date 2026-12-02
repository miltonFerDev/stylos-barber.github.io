import type { OpenPeriodCommand } from '../application/periods-service';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

function statusFor(errorCode: string): number {
  if (errorCode === 'PERMISSION_DENIED') return 403;
  if (errorCode === 'PERIOD_ALREADY_EXISTS') return 409;
  return 400;
}

/** Lista todos los períodos contables. */
export async function handlePeriodos(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'VIEW_BALANCES');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const periods = await container.periods.findAll();
  return json(200, { periods });
}

/** Abre un período nuevo (DIRECCION). */
export async function handleAbrirPeriodo(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const command: OpenPeriodCommand = {
    code: String(b.code ?? ''),
    startsOn: String(b.startsOn ?? ''),
    endsOn: String(b.endsOn ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.periodsService.openPeriod(ctx, command);

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { period: result.value });
}

/** Acciones sobre un período: revision | cerrar | reabrir (DIRECCION). */
export async function handlePeriodoAccion(
  container: FinanzasContainer,
  token: string | null,
  periodId: string,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const accion = String(b.accion ?? '');
  const ctx = commandContext(userId, crypto.randomUUID());

  let result;
  if (accion === 'revision') {
    result = await container.periodsService.submitForReview(ctx, { periodId });
  } else if (accion === 'cerrar') {
    result = await container.periodsService.closePeriod(ctx, { periodId });
  } else if (accion === 'reabrir') {
    result = await container.periodsService.reopenPeriod(ctx, { periodId, reason: String(b.reason ?? '') });
  } else {
    return json(400, { error: 'INVALID_ACTION' });
  }

  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(200, { period: result.value });
}
