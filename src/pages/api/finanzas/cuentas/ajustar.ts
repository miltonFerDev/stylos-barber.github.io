import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../finanzas/presentation/container';
import { handleAjustarSaldo } from '../../../../finanzas/presentation/opening';

export const prerender = false;

// POST /api/finanzas/cuentas/ajustar -> 201 { adjustment }
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleAjustarSaldo(buildContainer(), token, body);
};
