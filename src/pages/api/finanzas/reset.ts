import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleReset } from '../../../finanzas/presentation/reset';

export const prerender = false;

// POST /api/finanzas/reset -> 200 { ok }
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleReset(buildContainer(), token);
};
