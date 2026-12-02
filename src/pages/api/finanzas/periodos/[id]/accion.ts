import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../../finanzas/presentation/container';
import { handlePeriodoAccion } from '../../../../../finanzas/presentation/periodos';

export const prerender = false;

// POST /api/finanzas/periodos/:id/accion -> { period } | 400/401/403
// body: { accion: 'revision' | 'cerrar' | 'reabrir', reason? }
export const POST: APIRoute = async ({ request, params }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handlePeriodoAccion(buildContainer(), token, String(params.id ?? ''), body);
};
