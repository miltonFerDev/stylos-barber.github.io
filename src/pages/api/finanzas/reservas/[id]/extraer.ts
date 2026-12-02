import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../../finanzas/presentation/container';
import { handleExtraer } from '../../../../../finanzas/presentation/reservas';

export const prerender = false;

// POST /api/finanzas/reservas/[id]/extraer -> 201 { fund }
export const POST: APIRoute = async ({ request, params }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleExtraer(buildContainer(), token, String(params.id ?? ''), body);
};
