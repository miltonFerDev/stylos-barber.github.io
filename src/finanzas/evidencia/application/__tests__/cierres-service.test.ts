import { describe, expect, it } from 'vitest';
import { CierresService, type GuardarCierreCommand } from '../cierres-service';
import type { AuditEventInput, AuditRecorder } from '../../../domain/audit';
import type { Cierre, IntegranteCierre, Movimiento } from '../../domain/cierres';
import type { Integrante } from '../../domain/integrantes';
import type { CommandContext, RoleCode, UserId } from '../../../domain/types';
import type { EvidenceAuthorizer, RoleRepository } from '../evidence-permission-service';

const okAuthorize: EvidenceAuthorizer = () => Promise.resolve({ ok: true, value: undefined });

function rolesByUser(map: Record<string, RoleCode[]>): RoleRepository {
  return {
    findUserRoles: async (id: UserId) => map[id] ?? [],
    findActiveDelegations: async () => [],
  };
}

function ctx(actorId = 'actor-1', idempotencyKey = 'k-1'): CommandContext {
  return { actorUserId: actorId as UserId, idempotencyKey, now: '2026-12-10T12:00:00.000Z' };
}

class FakeCierres {
  private items = new Map<string, Cierre>();
  async findById(id: string) {
    return this.items.get(id) ?? null;
  }
  async findByJornada(jornada: string) {
    return [...this.items.values()].find((c) => c.jornada === jornada) ?? null;
  }
  async findByIdempotencyKey(key: string) {
    return [...this.items.values()].find((c) => c.idempotencyKey === key) ?? null;
  }
  async save(cierre: Cierre) {
    this.items.set(cierre.id, cierre);
    return cierre;
  }
}

class FakeDetalle {
  integrantes = new Map<string, IntegranteCierre[]>();
  movimientos = new Map<string, Movimiento[]>();
  async findIntegrantesByCierre(id: string) {
    return this.integrantes.get(id) ?? [];
  }
  async findMovimientosByCierre(id: string) {
    return this.movimientos.get(id) ?? [];
  }
  async saveIntegrante(i: IntegranteCierre) {
    const list = this.integrantes.get(i.cierreId) ?? [];
    list.push(i);
    this.integrantes.set(i.cierreId, list);
    return i;
  }
  async saveMovimiento(m: Movimiento) {
    const list = this.movimientos.get(m.cierreId) ?? [];
    list.push(m);
    this.movimientos.set(m.cierreId, list);
    return m;
  }
  async deleteIntegrantesByCierre(id: string) {
    this.integrantes.delete(id);
  }
  async deleteMovimientosByCierre(id: string) {
    this.movimientos.delete(id);
  }
}

let seq = 0;
function setup(roles: Record<string, RoleCode[]> = {}) {
  const integrante: Integrante = { id: 'p-1', displayName: 'Ezequiel' };
  const cierres = new FakeCierres();
  const detalle = new FakeDetalle();
  const auditEvents: AuditEventInput[] = [];
  const audit: AuditRecorder = { record: async (event) => void auditEvents.push(event) };
  const service = new CierresService({
    cierres,
    detalle,
    integrantes: { findById: async (id: string) => (id === integrante.id ? integrante : null), findAll: async () => [integrante] },
    audit,
    authorize: okAuthorize,
    roles: rolesByUser(roles),
    createId: () => `id-${++seq}`,
  });
  return { service, auditEvents };
}

function cmd(overrides: Partial<GuardarCierreCommand> = {}): GuardarCierreCommand {
  return {
    jornada: '2026-12-10',
    categorias: { servicios: true, productos: false },
    integrantes: [
      {
        integranteId: 'p-1',
        categorias: { servicios: true, productos: false },
        base: { amount: '1000.00', currency: 'ARS' },
        comision: { amount: '500.00', currency: 'ARS' },
        propina: { amount: '100.00', currency: 'ARS' },
        coincide: true,
        motivo: null,
        efectivo: { amount: '1600.00', currency: 'ARS' },
        transferencia: { amount: '0.00', currency: 'ARS' },
      },
    ],
    movimientos: [{ tipo: 'EGRESO', monto: { amount: '50.00', currency: 'ARS' }, concepto: 'Productos' }],
    ...overrides,
  };
}

describe('CierresService.confirmar', () => {
  it('confirma un cierre CONFIRMADO con version 1', async () => {
    const { service, auditEvents } = setup();
    const result = await service.confirmar(ctx(), cmd());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('CONFIRMADO');
    expect(result.value.version).toBe(1);
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].action).toBe('CIERRE_CONFIRMADO');
  });

  it('impide un segundo cierre confirmado en la misma jornada', async () => {
    const { service } = setup();
    const first = await service.confirmar(ctx('actor-1', 'k-1'), cmd());
    expect(first.ok).toBe(true);

    const second = await service.confirmar(ctx('actor-1', 'k-2'), cmd());
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe('CIERRE_DUPLICADO');
  });

  it('bloquea cuando el total pagado no coincide con lo liquidable', async () => {
    const { service } = setup();
    const result = await service.confirmar(
      ctx(),
      cmd({ integrantes: [{ ...cmd().integrantes[0], efectivo: { amount: '1500.00', currency: 'ARS' } }] })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('DIFERENCIA_PAGO');
  });

  it('exige motivo cuando no coincide con la fuente', async () => {
    const { service } = setup();
    const result = await service.confirmar(
      ctx(),
      cmd({ integrantes: [{ ...cmd().integrantes[0], coincide: false, motivo: null }] })
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('MOTIVO_REQUERIDO');
  });

  it('exige al menos una categoria', async () => {
    const { service } = setup();
    const result = await service.confirmar(ctx(), cmd({ categorias: { servicios: false, productos: false } }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('CATEGORIA_REQUERIDA');
  });
});

describe('CierresService.guardarBorrador', () => {
  it('guarda un borrador y confirmar lo promueve conservando la identidad', async () => {
    const { service } = setup();
    const draft = await service.guardarBorrador(ctx('actor-1', 'k-1'), cmd());
    expect(draft.ok && draft.value.status).toBe('BORRADOR');

    const confirmed = await service.confirmar(ctx('actor-1', 'k-2'), cmd());
    expect(confirmed.ok).toBe(true);
    if (draft.ok && confirmed.ok) expect(confirmed.value.id).toBe(draft.value.id);
  });
});

describe('CierresService.corregir', () => {
  it('incrementa la version de un cierre confirmado', async () => {
    const { service, auditEvents } = setup();
    const created = await service.confirmar(ctx('receptor-1', 'k-1'), cmd());
    if (!created.ok) throw new Error('no creado');

    const result = await service.corregir(ctx('receptor-1', 'k-2'), {
      ...cmd(),
      cierreId: created.value.id,
      motivo: 'Ajuste de categoria',
      categorias: { servicios: true, productos: true },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.version).toBe(2);
    expect(auditEvents).toHaveLength(2);
    expect(auditEvents[1].action).toBe('CIERRE_CORREGIDO');
  });
});
