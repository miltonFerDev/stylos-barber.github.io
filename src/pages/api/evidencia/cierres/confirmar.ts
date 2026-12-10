import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../finanzas/presentation/container';
import { handleConfirmarCierre } from '../../../../finanzas/presentation/evidencia';

export const prerender = false;

// POST /api/evidencia/cierres/confirmar -> 201 { cierre } | 400/401/403
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleConfirmarCierre(buildContainer(), token, body);
};
