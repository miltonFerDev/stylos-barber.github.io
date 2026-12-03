import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleRecaudaciones } from '../../../finanzas/presentation/recaudaciones';

export const prerender = false;

// GET /api/finanzas/recaudaciones -> { accounts, periods, pending, records }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleRecaudaciones(buildContainer(), token);
};
