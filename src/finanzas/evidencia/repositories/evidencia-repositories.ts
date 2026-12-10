import type { AuditEvent } from '../../domain/audit';
import type { Arqueo } from '../domain/arqueos';
import type { Cierre, IntegranteCierre, Movimiento } from '../domain/cierres';
import type { Integrante } from '../domain/integrantes';

/** Integrantes (barberos) leídos de `persons` (role = BARBERO, vigente). */
export type IntegranteRepository = {
  findById(id: string): Promise<Integrante | null>;
  findAll(): Promise<Integrante[]>;
};

/** `save` es upsert por id: la identidad es estable, la versión cambia. */
export type ArqueoRepository = {
  findById(id: string): Promise<Arqueo | null>;
  findByJornada(jornada: string): Promise<Arqueo[]>;
  findByIdempotencyKey(key: string): Promise<Arqueo | null>;
  save(arqueo: Arqueo): Promise<Arqueo>;
};

/** `save` es upsert por id o por jornada (un borrador por jornada). */
export type CierreRepository = {
  findById(id: string): Promise<Cierre | null>;
  findByJornada(jornada: string): Promise<Cierre | null>;
  findByIdempotencyKey(key: string): Promise<Cierre | null>;
  save(cierre: Cierre): Promise<Cierre>;
};

export type CierreDetalleRepository = {
  findIntegrantesByCierre(cierreId: string): Promise<IntegranteCierre[]>;
  findMovimientosByCierre(cierreId: string): Promise<Movimiento[]>;
  saveIntegrante(i: IntegranteCierre): Promise<IntegranteCierre>;
  saveMovimiento(m: Movimiento): Promise<Movimiento>;
  deleteIntegrantesByCierre(cierreId: string): Promise<void>;
  deleteMovimientosByCierre(cierreId: string): Promise<void>;
};

/** Trazabilidad vía audit_events (append-only, compartido con el sistema). */
export type EvidenciaAuditRepository = {
  findByRegistro(registroId: string): Promise<AuditEvent[]>;
};
