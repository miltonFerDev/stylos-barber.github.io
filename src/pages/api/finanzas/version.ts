import type { APIRoute } from 'astro';
import { json } from '../../../finanzas/presentation/http';

export const prerender = false;

// GET /api/finanzas/version -> { version } (público; solo el id de build, sin datos)
export const GET: APIRoute = () => json(200, { version: __FINANZAS_BUILD_ID__ });
