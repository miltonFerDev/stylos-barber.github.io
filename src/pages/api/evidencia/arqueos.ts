import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleConfirmarArqueo, handleEvidenciaArqueos } from '../../../finanzas/presentation/evidencia';

export const prerender = false;

// GET /api/evidencia/arqueos?jornada=YYYY-MM-DD -> { arqueos }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const jornada = new URL(request.url).searchParams.get('jornada') ?? '';
  return handleEvidenciaArqueos(buildContainer(), token, jornada);
};

// POST /api/evidencia/arqueos -> 201 { arqueo } | 400/401/403
export const POST: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const body = await request.json().catch(() => null);
  return handleConfirmarArqueo(buildContainer(), token, body);
};
