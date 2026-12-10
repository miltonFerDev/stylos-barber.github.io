import type { APIRoute } from 'astro';
import { buildContainer } from '../../../../finanzas/presentation/container';
import { handleCorregirArqueo } from '../../../../finanzas/presentation/evidencia';

export const prerender = false;

// PUT /api/evidencia/arqueos/:id -> 200 { arqueo } | 400/401/403
export const PUT: APIRoute = async ({ request, params }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleCorregirArqueo(buildContainer(), token, params.id ?? '', body);
};
