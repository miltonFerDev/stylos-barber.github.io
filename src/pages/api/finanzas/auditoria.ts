import type { APIRoute } from 'astro';
import { buildContainer } from '../../../finanzas/presentation/container';
import { handleAuditoria } from '../../../finanzas/presentation/auditoria';

export const prerender = false;

// GET /api/finanzas/auditoria -> { events }
export const GET: APIRoute = async ({ request }) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? null;
  return handleAuditoria(buildContainer(), token);
};
