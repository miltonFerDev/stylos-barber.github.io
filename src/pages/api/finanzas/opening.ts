import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleOpening } from '../../../finanzas/presentation/opening';

export const prerender = false;

// POST /api/finanzas/opening -> 201 { opening }
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleOpening(buildContainer(), token, body);
};
