import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleTarjetas } from '../../../finanzas/presentation/tarjetas';

export const prerender = false;

// GET /api/finanzas/tarjetas -> { accounts, periods, pending, records }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleTarjetas(buildContainer(), token);
};
