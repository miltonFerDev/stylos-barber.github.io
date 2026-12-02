import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../../finanzas/presentation/container';
import { handleConfirmarObligacion } from '../../../../../finanzas/presentation/obligaciones';

export const prerender = false;

// POST /api/finanzas/obligaciones/:id/confirmar -> 200 { obligation } | 400/401/403
export const POST: APIRoute = async ({ request, params }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleConfirmarObligacion(buildContainer(), token, String(params.id ?? ''), body);
};
