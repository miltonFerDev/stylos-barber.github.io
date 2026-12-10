import type { ConfirmarArqueoCommand, CorregirArqueoCommand } from '../evidencia/application/arqueos-service';
import type {
  CorregirCierreCommand,
  GuardarCierreCommand,
  IntegranteInput,
  MovimientoInput,
} from '../evidencia/application/cierres-service';
import type { Money } from '../domain/types';
import { commandContext, resolveActor } from './auth';
import type { FinanzasContainer } from './container';
import { json } from './http';

function statusFor(errorCode: string): number {
  return errorCode === 'PERMISSION_DENIED' ? 403 : 400;
}

function money(amount: string): Money {
  return { amount, currency: 'ARS' };
}

function parseCategorias(raw: unknown): { servicios: boolean; productos: boolean } {
  const c = (raw ?? {}) as Record<string, unknown>;
  return { servicios: Boolean(c.servicios), productos: Boolean(c.productos) };
}

function parseIntegrante(raw: Record<string, unknown>): IntegranteInput {
  return {
    integranteId: String(raw.integranteId ?? ''),
    categorias: parseCategorias(raw.categorias),
    base: money(String(raw.base ?? '0')),
    comision: money(String(raw.comision ?? '0')),
    propina: money(String(raw.propina ?? '0')),
    coincide: raw.coincide == null ? null : Boolean(raw.coincide),
    motivo: raw.motivo == null ? null : String(raw.motivo),
    efectivo: money(String(raw.efectivo ?? '0')),
    transferencia: money(String(raw.transferencia ?? '0')),
  };
}

function parseMovimiento(raw: Record<string, unknown>): MovimientoInput {
  return {
    tipo: raw.tipo === 'EGRESO' ? 'EGRESO' : 'INGRESO',
    monto: money(String(raw.monto ?? '0')),
    concepto: String(raw.concepto ?? ''),
  };
}

function parseCierreCommand(b: Record<string, unknown>): GuardarCierreCommand {
  const integrantes = Array.isArray(b.integrantes)
    ? (b.integrantes as unknown[]).map((i) => parseIntegrante(i as Record<string, unknown>))
    : [];
  const movimientos = Array.isArray(b.movimientos)
    ? (b.movimientos as unknown[]).map((m) => parseMovimiento(m as Record<string, unknown>))
    : [];
  return {
    jornada: String(b.jornada ?? ''),
    categorias: parseCategorias(b.categorias),
    integrantes,
    movimientos,
  };
}

export async function handleEvidenciaIntegrantes(container: FinanzasContainer, token: string | null): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.evidenciaAuthorize(ctx, 'VIEW_EVIDENCIA');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const integrantes = await container.evidenciaIntegrantes.findAll();
  return json(200, { integrantes });
}

export async function handleEvidenciaArqueos(
  container: FinanzasContainer,
  token: string | null,
  jornada: string
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.evidenciaAuthorize(ctx, 'VIEW_EVIDENCIA');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const arqueos = await container.evidenciaArqueos.findByJornada(jornada);
  return json(200, { arqueos });
}

export async function handleConfirmarArqueo(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const command: ConfirmarArqueoCommand = {
    jornada: String(b.jornada ?? ''),
    servicios: Number(b.servicios ?? 0),
    productos: Number(b.productos ?? 0),
    efectivo: money(String(b.efectivo ?? '0')),
    billetera: money(String(b.billetera ?? '0')),
    tarjetas: money(String(b.tarjetas ?? '0')),
    entregaIntegranteId: String(b.entregaIntegranteId ?? ''),
    recibeIntegranteId: String(b.recibeIntegranteId ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.evidenciaArqueos.confirmar(ctx, command);
  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { arqueo: result.value });
}

export async function handleCorregirArqueo(
  container: FinanzasContainer,
  token: string | null,
  arqueoId: string,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const command: CorregirArqueoCommand = {
    arqueoId,
    motivo: String(b.motivo ?? ''),
    jornada: String(b.jornada ?? ''),
    servicios: Number(b.servicios ?? 0),
    productos: Number(b.productos ?? 0),
    efectivo: money(String(b.efectivo ?? '0')),
    billetera: money(String(b.billetera ?? '0')),
    tarjetas: money(String(b.tarjetas ?? '0')),
    entregaIntegranteId: String(b.entregaIntegranteId ?? ''),
    recibeIntegranteId: String(b.recibeIntegranteId ?? ''),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.evidenciaArqueos.corregir(ctx, command);
  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(200, { arqueo: result.value });
}

export async function handleEvidenciaCierre(
  container: FinanzasContainer,
  token: string | null,
  jornada: string
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.evidenciaAuthorize(ctx, 'VIEW_EVIDENCIA');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const cierre = await container.evidenciaCierres.findByJornada(jornada);
  if (!cierre) return json(200, { cierre: null });

  const detalle = await container.evidenciaCierres.findDetalle(cierre.id);
  return json(200, { cierre, ...detalle });
}

export async function handleGuardarCierre(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const command = parseCierreCommand((body ?? {}) as Record<string, unknown>);
  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.evidenciaCierres.guardarBorrador(ctx, command);
  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(200, { cierre: result.value });
}

export async function handleConfirmarCierre(
  container: FinanzasContainer,
  token: string | null,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const command = parseCierreCommand((body ?? {}) as Record<string, unknown>);
  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.evidenciaCierres.confirmar(ctx, command);
  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(201, { cierre: result.value });
}

export async function handleCorregirCierre(
  container: FinanzasContainer,
  token: string | null,
  cierreId: string,
  body: unknown
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const b = (body ?? {}) as Record<string, unknown>;
  const command: CorregirCierreCommand = {
    cierreId,
    motivo: String(b.motivo ?? ''),
    ...parseCierreCommand(b),
  };

  const ctx = commandContext(userId, crypto.randomUUID());
  const result = await container.evidenciaCierres.corregir(ctx, command);
  if (!result.ok) {
    return json(statusFor(result.error.code), { error: result.error.code, message: result.error.message });
  }
  return json(200, { cierre: result.value });
}

export async function handleEvidenciaHistorial(
  container: FinanzasContainer,
  token: string | null,
  registroId: string
): Promise<Response> {
  const userId = await resolveActor(container.supabase, token);
  if (!userId) return json(401, { error: 'UNAUTHENTICATED' });

  const ctx = commandContext(userId, crypto.randomUUID());
  const authorized = await container.evidenciaAuthorize(ctx, 'VIEW_EVIDENCIA');
  if (!authorized.ok) return json(403, { error: authorized.error.code });

  const historial = await container.evidenciaAudit.findByRegistro(registroId);
  return json(200, { historial });
}
