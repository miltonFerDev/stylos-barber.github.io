import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

/**
 * Reinicia los registros a cero (solo DIRECCION). Llama a la RPC
 * `reset_finanzas_data()` que trunca toda la operación y vuelve a modo
 * configuración. La RPC solo es ejecutable por service_role (este endpoint).
 */
export async function handleReset(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.authorize(ctx, 'INITIALIZE_APP');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const { error } = await container.supabase.rpc('reset_finanzas_data');
  if (error) {
    return json(500, { error: 'RESET_FAILED', message: error.message });
  }

  return json(200, { ok: true });
}
