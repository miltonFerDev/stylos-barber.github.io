import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleResultado } from '../../../finanzas/presentation/resultado';

export const prerender = false;

// GET /api/finanzas/resultado?periodId=X -> { periods, statement }
export const GET: APIRoute = async ({ request, url }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const periodId = url.searchParams.get('periodId');
  return handleResultado(buildContainer(), token, periodId);
};
