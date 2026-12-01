import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleSetup } from '../../../finanzas/presentation/opening';

export const prerender = false;

// GET /api/finanzas/setup -> { initialized, accounts, periods }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleSetup(buildContainer(), token);
};
