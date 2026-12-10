import type { SupabaseClient } from '@supabase/supabase-js';
import { mapAuditEvent } from '../../repositories/mapping';
import type { Arqueo } from '../domain/arqueos';
import type { Cierre, IntegranteCierre, Movimiento } from '../domain/cierres';
import type {
  ArqueoRepository,
  CierreDetalleRepository,
  CierreRepository,
  EvidenciaAuditRepository,
  IntegranteRepository,
} from './evidencia-repositories';
import {
  mapArqueo,
  mapCierre,
  mapIntegrante,
  mapIntegranteCierre,
  mapMovimiento,
  moneyToDb,
  type DbRow,
} from './mapping-evidencia';

export class SupabaseIntegranteRepository implements IntegranteRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findById(id: string) {
    const { data } = await this.supabase
      .from('persons')
      .select('*')
      .eq('id', id)
      .eq('role', 'BARBERO')
      .is('valid_to', null)
      .maybeSingle();
    return data ? mapIntegrante(data as DbRow) : null;
  }

  async findAll() {
    const { data } = await this.supabase
      .from('persons')
      .select('*')
      .eq('role', 'BARBERO')
      .is('valid_to', null)
      .order('display_name');
    return (data ?? []).map((p) => mapIntegrante(p as DbRow));
  }
}

export class SupabaseArqueoRepository implements ArqueoRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findById(id: string) {
    const { data } = await this.supabase.from('evidencia_arqueos').select('*').eq('id', id).maybeSingle();
    return data ? mapArqueo(data as DbRow) : null;
  }

  async findByJornada(jornada: string) {
    const { data } = await this.supabase
      .from('evidencia_arqueos')
      .select('*')
      .eq('jornada', jornada)
      .order('created_at');
    return (data ?? []).map((a) => mapArqueo(a as DbRow));
  }

  async findByIdempotencyKey(key: string) {
    const { data } = await this.supabase
      .from('evidencia_arqueos')
      .select('*')
      .eq('idempotency_key', key)
      .maybeSingle();
    return data ? mapArqueo(data as DbRow) : null;
  }

  async save(arqueo: Arqueo) {
    await this.supabase.from('evidencia_arqueos').upsert(
      {
        id: arqueo.id,
        jornada: arqueo.jornada,
        servicios: arqueo.servicios,
        productos: arqueo.productos,
        efectivo: moneyToDb(arqueo.efectivo),
        billetera: moneyToDb(arqueo.billetera),
        tarjetas: moneyToDb(arqueo.tarjetas),
        entrega_integrante_id: arqueo.entregaIntegranteId,
        recibe_integrante_id: arqueo.recibeIntegranteId,
        status: arqueo.status,
        version: arqueo.version,
        idempotency_key: arqueo.idempotencyKey,
        created_by: arqueo.createdBy,
        created_at: arqueo.createdAt,
      },
      { onConflict: 'id' }
    );
    return arqueo;
  }
}

export class SupabaseCierreRepository implements CierreRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findById(id: string) {
    const { data } = await this.supabase.from('evidencia_cierres').select('*').eq('id', id).maybeSingle();
    return data ? mapCierre(data as DbRow) : null;
  }

  async findByJornada(jornada: string) {
    const { data } = await this.supabase
      .from('evidencia_cierres')
      .select('*')
      .eq('jornada', jornada)
      .maybeSingle();
    return data ? mapCierre(data as DbRow) : null;
  }

  async findByIdempotencyKey(key: string) {
    const { data } = await this.supabase
      .from('evidencia_cierres')
      .select('*')
      .eq('idempotency_key', key)
      .maybeSingle();
    return data ? mapCierre(data as DbRow) : null;
  }

  async save(cierre: Cierre) {
    await this.supabase.from('evidencia_cierres').upsert(
      {
        id: cierre.id,
        jornada: cierre.jornada,
        servicios: cierre.servicios,
        productos: cierre.productos,
        status: cierre.status,
        version: cierre.version,
        idempotency_key: cierre.idempotencyKey,
        created_by: cierre.createdBy,
        created_at: cierre.createdAt,
        confirmed_at: cierre.confirmedAt,
      },
      { onConflict: 'id' }
    );
    return cierre;
  }
}

export class SupabaseCierreDetalleRepository implements CierreDetalleRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findIntegrantesByCierre(cierreId: string) {
    const { data } = await this.supabase
      .from('evidencia_cierre_integrantes')
      .select('*')
      .eq('cierre_id', cierreId);
    return (data ?? []).map((i) => mapIntegranteCierre(i as DbRow));
  }

  async findMovimientosByCierre(cierreId: string) {
    const { data } = await this.supabase
      .from('evidencia_movimientos')
      .select('*')
      .eq('cierre_id', cierreId);
    return (data ?? []).map((m) => mapMovimiento(m as DbRow));
  }

  async saveIntegrante(i: IntegranteCierre) {
    await this.supabase.from('evidencia_cierre_integrantes').insert({
      id: i.id,
      cierre_id: i.cierreId,
      integrante_id: i.integranteId,
      base: moneyToDb(i.base),
      comision: moneyToDb(i.comision),
      propina: moneyToDb(i.propina),
      coincide: i.coincide,
      motivo: i.motivo,
      efectivo: moneyToDb(i.efectivo),
      transferencia: moneyToDb(i.transferencia),
    });
    return i;
  }

  async saveMovimiento(m: Movimiento) {
    await this.supabase.from('evidencia_movimientos').insert({
      id: m.id,
      cierre_id: m.cierreId,
      tipo: m.tipo,
      monto: moneyToDb(m.monto),
      concepto: m.concepto,
    });
    return m;
  }

  async deleteIntegrantesByCierre(cierreId: string) {
    await this.supabase.from('evidencia_cierre_integrantes').delete().eq('cierre_id', cierreId);
  }

  async deleteMovimientosByCierre(cierreId: string) {
    await this.supabase.from('evidencia_movimientos').delete().eq('cierre_id', cierreId);
  }
}

export class SupabaseEvidenciaAuditRepository implements EvidenciaAuditRepository {
  constructor(private readonly supabase: SupabaseClient) {}

  async findByRegistro(registroId: string) {
    const { data } = await this.supabase
      .from('audit_events')
      .select('*')
      .in('entity_type', ['arqueo', 'cierre'])
      .eq('entity_id', registroId)
      .order('occurred_at', { ascending: true });
    return (data ?? []).map((e) => mapAuditEvent(e as DbRow));
  }
}
