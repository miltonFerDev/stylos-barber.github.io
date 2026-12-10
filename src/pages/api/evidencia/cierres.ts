import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleEvidenciaCierre, handleGuardarCierre } from '../../../finanzas/presentation/evidencia';

export const prerender = false;

// GET /api/evidencia/cierres?jornada=YYYY-MM-DD -> { cierre, integrantes, movimientos }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const jornada = new URL(request.url).searchParams.get('jornada') ?? '';
  return handleEvidenciaCierre(buildContainer(), token, jornada);
};

// POST /api/evidencia/cierres -> 200 { cierre } (borrador)
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleGuardarCierre(buildContainer(), token, body);
};
