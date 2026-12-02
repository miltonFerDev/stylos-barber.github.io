import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

/** Log de auditoría (eventos recientes). Gated por VIEW_AUDIT dentro del servicio. */
export async function handleAuditoria(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.reports.auditLog(ctx);

  if (!result.ok) {
    const status = result.error.code === 'PERMISSION_DENIED' ? 403 : 500;
    return json(status, { error: result.error.code, message: result.error.message });
  }

  return json(200, { events: result.value.events });
}
