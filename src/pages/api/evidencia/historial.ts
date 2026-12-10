import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleEvidenciaHistorial } from '../../../finanzas/presentation/evidencia';

export const prerender = false;

// GET /api/evidencia/historial?registro=<id> -> { historial }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  const registroId = new URL(request.url).searchParams.get('registro') ?? '';
  return handleEvidenciaHistorial(buildContainer(), token, registroId);
};
