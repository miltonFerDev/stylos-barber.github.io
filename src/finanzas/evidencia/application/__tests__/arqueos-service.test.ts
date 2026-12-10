import { describe, expect, it } from 'vitest';
import { ArqueosService, type ConfirmarArqueoCommand } from '../arqueos-service';
import type { AuditEventInput, AuditRecorder } from '../../../domain/audit';
import type { Arqueo } from '../../domain/arqueos';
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

class FakeArqueos {
  private items = new Map<string, Arqueo>();
  async findById(id: string) {
    return this.items.get(id) ?? null;
  }
  async findByJornada(jornada: string) {
    return [...this.items.values()].filter((a) => a.jornada === jornada);
  }
  async findByIdempotencyKey(key: string) {
    return [...this.items.values()].find((a) => a.idempotencyKey === key) ?? null;
  }
  async save(arqueo: Arqueo) {
    this.items.set(arqueo.id, arqueo);
    return arqueo;
  }
}

class FakeIntegrantes {
  constructor(private readonly items: Integrante[]) {}
  async findById(id: string) {
    return this.items.find((i) => i.id === id) ?? null;
  }
  async findAll() {
    return this.items;
  }
}

let seq = 0;
function setup(roles: Record<string, RoleCode[]> = {}) {
  const integrante: Integrante = { id: 'p-1', displayName: 'Ezequiel' };
  const arqueos = new FakeArqueos();
  const integrantes = new FakeIntegrantes([integrante]);
  const auditEvents: AuditEventInput[] = [];
  const audit: AuditRecorder = { record: async (event) => void auditEvents.push(event) };
  const service = new ArqueosService({
    arqueos,
    integrantes,
    audit,
    authorize: okAuthorize,
    roles: rolesByUser(roles),
    createId: () => `id-${++seq}`,
  });
  return { service, auditEvents };
}

function cmd(overrides: Partial<ConfirmarArqueoCommand> = {}): ConfirmarArqueoCommand {
  return {
    jornada: '2026-12-10',
    servicios: 3,
    productos: 1,
    efectivo: { amount: '500.00', currency: 'ARS' },
    billetera: { amount: '0.00', currency: 'ARS' },
    tarjetas: { amount: '100.00', currency: 'ARS' },
    entregaIntegranteId: 'p-1',
    recibeIntegranteId: 'p-1',
    ...overrides,
  };
}

describe('ArqueosService.confirmar', () => {
  it('crea un arqueo CONFIRMADO con version 1 y registra audit', async () => {
    const { service, auditEvents } = setup();
    const result = await service.confirmar(ctx(), cmd());

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.status).toBe('CONFIRMADO');
    expect(result.value.version).toBe(1);
    expect(auditEvents).toHaveLength(1);
    expect(auditEvents[0].action).toBe('ARQUEO_CREADO');
  });

  it('es idempotente por idempotencyKey', async () => {
    const { service } = setup();
    const first = await service.confirmar(ctx('actor-1', 'same-key'), cmd());
    const second = await service.confirmar(ctx('actor-1', 'same-key'), cmd());

    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) expect(second.value.id).toBe(first.value.id);
  });

  it('rechaza importes negativos', async () => {
    const { service } = setup();
    const result = await service.confirmar(ctx(), cmd({ efectivo: { amount: '-5.00', currency: 'ARS' } }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('VALIDATION_FAILED');
  });

  it('rechaza integrante inexistente', async () => {
    const { service } = setup();
    const result = await service.confirmar(ctx(), cmd({ entregaIntegranteId: 'no-existe' }));

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('INTEGRANTE_NOT_FOUND');
  });
});

describe('ArqueosService.corregir', () => {
  it('incrementa la version y registra audit con motivo', async () => {
    const { service, auditEvents } = setup();
    const created = await service.confirmar(ctx('receptor-1', 'k-1'), cmd());
    if (!created.ok) throw new Error('no creado');

    const result = await service.corregir(
      ctx('receptor-1', 'k-2'),
      { ...cmd(), arqueoId: created.value.id, motivo: 'Error de tipeo', servicios: 4 }
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.version).toBe(2);
    expect(result.value.servicios).toBe(4);
    expect(auditEvents).toHaveLength(2);
    expect(auditEvents[1].action).toBe('ARQUEO_CORREGIDO');
  });

  it('RECEPCION solo corrige sus propios arqueos', async () => {
    const roles: Record<string, RoleCode[]> = {
      'receptor-1': ['RECEPCION'],
      'receptor-2': ['RECEPCION'],
      'director-1': ['DIRECCION'],
    };
    const { service } = setup(roles);
    const created = await service.confirmar(ctx('receptor-1', 'k-1'), cmd());
    if (!created.ok) throw new Error('no creado');

    const propio = await service.corregir(ctx('receptor-1', 'k-2'), { ...cmd(), arqueoId: created.value.id, motivo: 'x' });
    expect(propio.ok).toBe(true);

    const ajeno = await service.corregir(ctx('receptor-2', 'k-3'), { ...cmd(), arqueoId: created.value.id, motivo: 'x' });
    expect(ajeno.ok).toBe(false);
    if (!ajeno.ok) expect(ajeno.error.code).toBe('PERMISSION_DENIED');

    const director = await service.corregir(ctx('director-1', 'k-4'), { ...cmd(), arqueoId: created.value.id, motivo: 'x' });
    expect(director.ok).toBe(true);
  });
});
