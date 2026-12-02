import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../../finanzas/presentation/container';
import { handleIngresar } from '../../../../../finanzas/presentation/reservas';

export const prerender = false;

// POST /api/finanzas/reservas/[id]/ingresar -> 201 { fund }
export const POST: APIRoute = async ({ request, params }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleIngresar(buildContainer(), token, String(params.id ?? ''), body);
};
