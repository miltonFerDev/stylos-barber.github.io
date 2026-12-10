import type { AuditRecorder } from '../../domain/audit';
import { domainError } from '../../domain/errors';
import type { CommandContext, Money, Result, UserId } from '../../domain/types';
import { esCantidadValida, type Arqueo } from '../domain/arqueos';
import { esImporteNoNegativo } from '../domain/cierres';
import type { ArqueoRepository, IntegranteRepository } from '../repositories/evidencia-repositories';
import type { EvidenceAuthorizer, RoleRepository } from './evidence-permission-service';

export type ConfirmarArqueoCommand = {
  jornada: string;
  servicios: number;
  productos: number;
  efectivo: Money;
  billetera: Money;
  tarjetas: Money;
  entregaIntegranteId: string;
  recibeIntegranteId: string;
};

export type CorregirArqueoCommand = ConfirmarArqueoCommand & {
  arqueoId: string;
  motivo: string;
};

export type ArqueosServiceDependencies = {
  arqueos: ArqueoRepository;
  integrantes: IntegranteRepository;
  audit: AuditRecorder;
  authorize: EvidenceAuthorizer;
  roles: RoleRepository;
  createId: () => string;
};

export class ArqueosService {
  constructor(private readonly deps: ArqueosServiceDependencies) {}

  async confirmar(ctx: CommandContext, cmd: ConfirmarArqueoCommand): Promise<Result<Arqueo>> {
    const authorized = await this.deps.authorize(ctx, 'CONFIRM_ARQUEO');
    if (!authorized.ok) return authorized;

    const previous = await this.deps.arqueos.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous) return { ok: true, value: previous };

    const valid = await this.validateCampos(cmd);
    if (!valid.ok) return valid;

    const arqueo: Arqueo = {
      id: this.deps.createId(),
      jornada: cmd.jornada,
      servicios: cmd.servicios,
      productos: cmd.productos,
      efectivo: cmd.efectivo,
      billetera: cmd.billetera,
      tarjetas: cmd.tarjetas,
      entregaIntegranteId: cmd.entregaIntegranteId,
      recibeIntegranteId: cmd.recibeIntegranteId,
      status: 'CONFIRMADO',
      version: 1,
      idempotencyKey: ctx.idempotencyKey,
      createdBy: ctx.actorUserId,
      createdAt: ctx.now,
    };

    await this.deps.arqueos.save(arqueo);
    await this.deps.audit.record({
      entityType: 'arqueo',
      entityId: arqueo.id,
      action: 'ARQUEO_CREADO',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
      details: { valorAnterior: null, valorNuevo: arqueo },
    });

    return { ok: true, value: arqueo };
  }

  async corregir(ctx: CommandContext, cmd: CorregirArqueoCommand): Promise<Result<Arqueo>> {
    const authorized = await this.deps.authorize(ctx, 'CORREGIR_ARQUEO');
    if (!authorized.ok) return authorized;

    if (cmd.motivo.trim().length === 0) {
      return { ok: false, error: domainError('MISSING_REASON', 'La correccion requiere un motivo.', true) };
    }

    const existing = await this.deps.arqueos.findById(cmd.arqueoId);
    if (!existing) {
      return {
        ok: false,
        error: domainError('ARQUEO_NOT_FOUND', 'El arqueo no existe.', true, { arqueoId: cmd.arqueoId }),
      };
    }

    if (!(await this.canCorrect(ctx, existing.createdBy))) {
      return {
        ok: false,
        error: domainError('PERMISSION_DENIED', 'Solo podes corregir tus propios arqueos.', false),
      };
    }

    const valid = await this.validateCampos(cmd);
    if (!valid.ok) return valid;

    const updated: Arqueo = {
      ...existing,
      jornada: cmd.jornada,
      servicios: cmd.servicios,
      productos: cmd.productos,
      efectivo: cmd.efectivo,
      billetera: cmd.billetera,
      tarjetas: cmd.tarjetas,
      entregaIntegranteId: cmd.entregaIntegranteId,
      recibeIntegranteId: cmd.recibeIntegranteId,
      version: existing.version + 1,
    };

    await this.deps.arqueos.save(updated);
    await this.deps.audit.record({
      entityType: 'arqueo',
      entityId: existing.id,
      action: 'ARQUEO_CORREGIDO',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: cmd.motivo.trim(),
      details: { valorAnterior: existing, valorNuevo: updated },
    });

    return { ok: true, value: updated };
  }

  async findByJornada(jornada: string): Promise<Arqueo[]> {
    return this.deps.arqueos.findByJornada(jornada);
  }

  async findById(id: string): Promise<Arqueo | null> {
    return this.deps.arqueos.findById(id);
  }

  private async validateCampos(cmd: ConfirmarArqueoCommand): Promise<Result<void>> {
    if (!cmd.jornada.trim()) {
      return { ok: false, error: domainError('MISSING_REQUIRED_FIELD', 'La jornada es obligatoria.', true) };
    }
    if (!esCantidadValida(cmd.servicios) || !esCantidadValida(cmd.productos)) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'Las cantidades deben ser enteras no negativas.', true),
      };
    }
    for (const m of [cmd.efectivo, cmd.billetera, cmd.tarjetas]) {
      if (!esImporteNoNegativo(m)) {
        return { ok: false, error: domainError('VALIDATION_FAILED', 'Los importes no pueden ser negativos.', true) };
      }
    }

    const [entrega, recibe] = await Promise.all([
      this.deps.integrantes.findById(cmd.entregaIntegranteId),
      this.deps.integrantes.findById(cmd.recibeIntegranteId),
    ]);
    if (!entrega || !recibe) {
      return {
        ok: false,
        error: domainError('INTEGRANTE_NOT_FOUND', 'Quien entrega o recibe no existe o no esta activo.', true),
      };
    }

    return { ok: true, value: undefined };
  }

  private async canCorrect(ctx: CommandContext, ownerId: UserId): Promise<boolean> {
    if (ownerId === ctx.actorUserId) return true;
    const roles = await this.deps.roles.findUserRoles(ctx.actorUserId);
    return roles.includes('DIRECCION') || roles.includes('TESORERIA') || roles.includes('DEV');
  }
}
