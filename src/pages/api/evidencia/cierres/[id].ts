import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../finanzas/presentation/container';
import { handleCorregirCierre } from '../../../../finanzas/presentation/evidencia';

export const prerender = false;

// PUT /api/evidencia/cierres/:id -> 200 { cierre } | 400/401/403
export const PUT: APIRoute = async ({ request, params }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleCorregirCierre(buildContainer(), token, params.id ?? '', body);
};
