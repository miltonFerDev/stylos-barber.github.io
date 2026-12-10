import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleEvidenciaIntegrantes } from '../../../finanzas/presentation/evidencia';

export const prerender = false;

// GET /api/evidencia/integrantes -> { integrantes }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleEvidenciaIntegrantes(buildContainer(), token);
};
