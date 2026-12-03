import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../finanzas/presentation/container';
import { handleRegistrarRecaudacion } from '../../../../finanzas/presentation/recaudaciones';

export const prerender = false;

// POST /api/finanzas/recaudaciones/registrar -> 201 { recaudacion }
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleRegistrarRecaudacion(buildContainer(), token, body);
};
