import type { Arqueo } from '../domain/arqueos';
import type { Cierre, IntegranteCierre, Movimiento } from '../domain/cierres';
import type { Integrante } from '../domain/integrantes';
import type { Money, UserId } from '../../domain/types';

export type DbRow = Record<string, unknown>;

function asUserId(value: unknown): UserId {
  return value as UserId;
}

// Moneda única ARS para la evidencia (decisión cerrada): sin columna currency.
export function moneyToDb(money: Money): number {
  return Number(money.amount);
}

export function dbToMoney(value: unknown): Money {
  const n = value == null ? 0 : Number(value);
  return { amount: n.toFixed(2), currency: 'ARS' };
}

/** Integrante leído de `persons` (el repositorio ya filtra role=BARBERO y vigente). */
export function mapIntegrante(row: DbRow): Integrante {
  return {
    id: String(row.id),
    displayName: String(row.display_name),
  };
}

export function mapArqueo(row: DbRow): Arqueo {
  return {
    id: String(row.id),
    jornada: String(row.jornada),
    servicios: Number(row.servicios),
    productos: Number(row.productos),
    efectivo: dbToMoney(row.efectivo),
    billetera: dbToMoney(row.billetera),
    tarjetas: dbToMoney(row.tarjetas),
    entregaIntegranteId: String(row.entrega_integrante_id),
    recibeIntegranteId: String(row.recibe_integrante_id),
    status: row.status as Arqueo['status'],
    version: Number(row.version),
    idempotencyKey: String(row.idempotency_key),
    createdBy: asUserId(row.created_by),
    createdAt: String(row.created_at),
  };
}

export function mapCierre(row: DbRow): Cierre {
  return {
    id: String(row.id),
    jornada: String(row.jornada),
    categorias: (row.categorias as Cierre['categorias']) ?? { servicios: false, productos: false },
    status: row.status as Cierre['status'],
    version: Number(row.version),
    idempotencyKey: String(row.idempotency_key),
    createdBy: asUserId(row.created_by),
    createdAt: String(row.created_at),
    confirmedAt: row.confirmed_at == null ? null : String(row.confirmed_at),
  };
}

export function mapIntegranteCierre(row: DbRow): IntegranteCierre {
  return {
    id: String(row.id),
    cierreId: String(row.cierre_id),
    integranteId: String(row.integrante_id),
    categorias: row.categorias as IntegranteCierre['categorias'],
    base: dbToMoney(row.base),
    comision: dbToMoney(row.comision),
    propina: dbToMoney(row.propina),
    coincide: row.coincide == null ? null : Boolean(row.coincide),
    motivo: row.motivo == null ? null : String(row.motivo),
    efectivo: dbToMoney(row.efectivo),
    transferencia: dbToMoney(row.transferencia),
  };
}

export function mapMovimiento(row: DbRow): Movimiento {
  return {
    id: String(row.id),
    cierreId: String(row.cierre_id),
    tipo: row.tipo as Movimiento['tipo'],
    monto: dbToMoney(row.monto),
    concepto: String(row.concepto),
  };
}
