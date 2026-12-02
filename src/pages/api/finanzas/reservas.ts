import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleCrearFondo, handleReservas } from '../../../finanzas/presentation/reservas';

export const prerender = false;

// GET /api/finanzas/reservas -> { funds, accounts }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleReservas(buildContainer(), token);
};

// POST /api/finanzas/reservas -> 201 { fund }
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleCrearFondo(buildContainer(), token, body);
};
