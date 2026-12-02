import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleAbrirPeriodo, handlePeriodos } from '../../../finanzas/presentation/periodos';

export const prerender = false;

// GET /api/finanzas/periodos -> { periods }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handlePeriodos(buildContainer(), token);
};

// POST /api/finanzas/periodos -> 201 { period } | 400/401/403/409
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleAbrirPeriodo(buildContainer(), token, body);
};
