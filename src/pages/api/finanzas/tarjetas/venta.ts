import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../finanzas/presentation/container';
import { handleRegistrarVenta } from '../../../../finanzas/presentation/tarjetas';

export const prerender = false;

// POST /api/finanzas/tarjetas/venta -> 201 { venta }
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleRegistrarVenta(buildContainer(), token, body);
};
