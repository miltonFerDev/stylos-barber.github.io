import type { AuditRecorder } from '../../domain/audit';
import { domainError } from '../../domain/errors';
import { toMinor } from '../../domain/money';
import type { CommandContext, Money, Result, UserId } from '../../domain/types';
import { esCantidadValida } from '../domain/arqueos';
import {
  diferenciaPago,
  esImporteNoNegativo,
  type Cierre,
  type IntegranteCierre,
  type Movimiento,
  type MovimientoTipo,
} from '../domain/cierres';
import type {
  CierreDetalleRepository,
  CierreRepository,
  IntegranteRepository,
} from '../repositories/evidencia-repositories';
import type { EvidenceAuthorizer, RoleRepository } from './evidence-permission-service';

export type IntegranteInput = {
  integranteId: string;
  base: Money;
  comision: Money;
  propina: Money;
  coincide: boolean | null;
  motivo: string | null;
  efectivo: Money;
  transferencia: Money;
};

export type MovimientoInput = {
  tipo: MovimientoTipo;
  monto: Money;
  concepto: string;
};

export type GuardarCierreCommand = {
  jornada: string;
  servicios: number;
  productos: number;
  integrantes: IntegranteInput[];
  movimientos: MovimientoInput[];
};

export type CorregirCierreCommand = GuardarCierreCommand & {
  cierreId: string;
  motivo: string;
};

export type CierresServiceDependencies = {
  cierres: CierreRepository;
  detalle: CierreDetalleRepository;
  integrantes: IntegranteRepository;
  audit: AuditRecorder;
  authorize: EvidenceAuthorizer;
  roles: RoleRepository;
  createId: () => string;
};

export class CierresService {
  constructor(private readonly deps: CierresServiceDependencies) {}

  async guardarBorrador(ctx: CommandContext, cmd: GuardarCierreCommand): Promise<Result<Cierre>> {
    const authorized = await this.deps.authorize(ctx, 'CONFIRM_CIERRE');
    if (!authorized.ok) return authorized;

    if (!cmd.jornada.trim()) {
      return { ok: false, error: domainError('MISSING_REQUIRED_FIELD', 'La jornada es obligatoria.', true) };
    }

    let cierre = await this.deps.cierres.findByJornada(cmd.jornada);
    if (cierre && cierre.status === 'CONFIRMADO') {
      return {
        ok: false,
        error: domainError('CIERRE_DUPLICADO', 'Ya existe un cierre confirmado para esa jornada.', true, {
          jornada: cmd.jornada,
        }),
      };
    }

    if (!cierre) {
      cierre = {
        id: this.deps.createId(),
        jornada: cmd.jornada,
        servicios: cmd.servicios,
        productos: cmd.productos,
        status: 'BORRADOR',
        version: 0,
        idempotencyKey: ctx.idempotencyKey,
        createdBy: ctx.actorUserId,
        createdAt: ctx.now,
        confirmedAt: null,
      };
    } else {
      cierre = { ...cierre, servicios: cmd.servicios, productos: cmd.productos };
    }

    await this.deps.cierres.save(cierre);
    await this.replaceDetalle(cierre.id, cmd);

    return { ok: true, value: cierre };
  }

  async confirmar(ctx: CommandContext, cmd: GuardarCierreCommand): Promise<Result<Cierre>> {
    const authorized = await this.deps.authorize(ctx, 'CONFIRM_CIERRE');
    if (!authorized.ok) return authorized;

    const previous = await this.deps.cierres.findByIdempotencyKey(ctx.idempotencyKey);
    if (previous && previous.status === 'CONFIRMADO') return { ok: true, value: previous };

    let cierre = await this.deps.cierres.findByJornada(cmd.jornada);
    if (cierre && cierre.status === 'CONFIRMADO') {
      return {
        ok: false,
        error: domainError('CIERRE_DUPLICADO', 'Ya existe un cierre confirmado para esa jornada.', true, {
          jornada: cmd.jornada,
        }),
      };
    }

    const valid = await this.validateConfirmacion(cmd);
    if (!valid.ok) return valid;

    if (!cierre) {
      cierre = {
        id: this.deps.createId(),
        jornada: cmd.jornada,
        servicios: cmd.servicios,
        productos: cmd.productos,
        status: 'CONFIRMADO',
        version: 1,
        idempotencyKey: ctx.idempotencyKey,
        createdBy: ctx.actorUserId,
        createdAt: ctx.now,
        confirmedAt: ctx.now,
      };
    } else {
      cierre = { ...cierre, servicios: cmd.servicios, productos: cmd.productos, status: 'CONFIRMADO', version: 1, confirmedAt: ctx.now };
    }

    await this.deps.cierres.save(cierre);
    await this.replaceDetalle(cierre.id, cmd);
    await this.deps.audit.record({
      entityType: 'cierre',
      entityId: cierre.id,
      action: 'CIERRE_CONFIRMADO',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: null,
      details: { valorAnterior: null, valorNuevo: cierre },
    });

    return { ok: true, value: cierre };
  }

  async corregir(ctx: CommandContext, cmd: CorregirCierreCommand): Promise<Result<Cierre>> {
    const authorized = await this.deps.authorize(ctx, 'CORREGIR_CIERRE');
    if (!authorized.ok) return authorized;

    if (cmd.motivo.trim().length === 0) {
      return { ok: false, error: domainError('MISSING_REASON', 'La correccion requiere un motivo.', true) };
    }

    const existing = await this.deps.cierres.findById(cmd.cierreId);
    if (!existing) {
      return {
        ok: false,
        error: domainError('CIERRE_NOT_FOUND', 'El cierre no existe.', true, { cierreId: cmd.cierreId }),
      };
    }
    if (existing.status !== 'CONFIRMADO') {
      return {
        ok: false,
        error: domainError('INVALID_STATE', 'Solo se puede corregir un cierre confirmado.', true),
      };
    }

    if (!(await this.canCorrect(ctx, existing.createdBy))) {
      return {
        ok: false,
        error: domainError('PERMISSION_DENIED', 'Solo podes corregir tus propios cierres.', false),
      };
    }

    const valid = await this.validateConfirmacion(cmd);
    if (!valid.ok) return valid;

    const updated: Cierre = {
      ...existing,
      servicios: cmd.servicios,
      productos: cmd.productos,
      version: existing.version + 1,
    };

    await this.deps.cierres.save(updated);
    await this.replaceDetalle(updated.id, cmd);
    await this.deps.audit.record({
      entityType: 'cierre',
      entityId: existing.id,
      action: 'CIERRE_CORREGIDO',
      actorUserId: ctx.actorUserId,
      occurredAt: ctx.now,
      reason: cmd.motivo.trim(),
      details: { valorAnterior: existing, valorNuevo: updated },
    });

    return { ok: true, value: updated };
  }

  async findByJornada(jornada: string): Promise<Cierre | null> {
    return this.deps.cierres.findByJornada(jornada);
  }

  async findById(id: string): Promise<Cierre | null> {
    return this.deps.cierres.findById(id);
  }

  async findDetalle(cierreId: string): Promise<{ integrantes: IntegranteCierre[]; movimientos: Movimiento[] }> {
    const [integrantes, movimientos] = await Promise.all([
      this.deps.detalle.findIntegrantesByCierre(cierreId),
      this.deps.detalle.findMovimientosByCierre(cierreId),
    ]);
    return { integrantes, movimientos };
  }

  private async validateConfirmacion(cmd: GuardarCierreCommand): Promise<Result<void>> {
    if (!cmd.jornada.trim()) {
      return { ok: false, error: domainError('MISSING_REQUIRED_FIELD', 'La jornada es obligatoria.', true) };
    }
    if (!esCantidadValida(cmd.servicios) || !esCantidadValida(cmd.productos)) {
      return {
        ok: false,
        error: domainError('VALIDATION_FAILED', 'Las cantidades deben ser enteras no negativas.', true),
      };
    }
    if (cmd.servicios + cmd.productos <= 0) {
      return {
        ok: false,
        error: domainError('CATEGORIA_REQUERIDA', 'Ingresa la cantidad de servicios o productos del dia.', true),
      };
    }

    for (const i of cmd.integrantes) {
      const integrante = await this.deps.integrantes.findById(i.integranteId);
      if (!integrante) {
        return {
          ok: false,
          error: domainError('INTEGRANTE_NOT_FOUND', 'Un integrante no existe o no esta activo.', true, {
            integranteId: i.integranteId,
          }),
        };
      }
      for (const m of [i.base, i.comision, i.propina, i.efectivo, i.transferencia]) {
        if (!esImporteNoNegativo(m)) {
          return { ok: false, error: domainError('VALIDATION_FAILED', 'Los importes no pueden ser negativos.', true) };
        }
      }
      if (i.coincide === false && (!i.motivo || !i.motivo.trim())) {
        return {
          ok: false,
          error: domainError('MOTIVO_REQUERIDO', 'Indica el motivo de la discrepancia.', true),
        };
      }
      if (diferenciaPago(i) !== 0n) {
        return {
          ok: false,
          error: domainError('DIFERENCIA_PAGO', 'El total pagado no coincide con el importe a liquidar.', true),
        };
      }
    }

    for (const mv of cmd.movimientos) {
      if (!mv.concepto.trim()) {
        return { ok: false, error: domainError('VALIDATION_FAILED', 'El concepto es obligatorio.', true) };
      }
      if (!esImporteNoNegativo(mv.monto) || toMinor(mv.monto) === 0n) {
        return {
          ok: false,
          error: domainError('VALIDATION_FAILED', 'El monto del movimiento debe ser mayor a cero.', true),
        };
      }
    }

    return { ok: true, value: undefined };
  }

  private async replaceDetalle(cierreId: string, cmd: GuardarCierreCommand): Promise<void> {
    await this.deps.detalle.deleteIntegrantesByCierre(cierreId);
    await this.deps.detalle.deleteMovimientosByCierre(cierreId);

    for (const i of cmd.integrantes) {
      await this.deps.detalle.saveIntegrante({
        id: this.deps.createId(),
        cierreId,
        integranteId: i.integranteId,
        base: i.base,
        comision: i.comision,
        propina: i.propina,
        coincide: i.coincide,
        motivo: i.motivo,
        efectivo: i.efectivo,
        transferencia: i.transferencia,
      });
    }

    for (const mv of cmd.movimientos) {
      await this.deps.detalle.saveMovimiento({
        id: this.deps.createId(),
        cierreId,
        tipo: mv.tipo,
        monto: mv.monto,
        concepto: mv.concepto,
      });
    }
  }

  private async canCorrect(ctx: CommandContext, ownerId: UserId): Promise<boolean> {
    if (ownerId === ctx.actorUserId) return true;
    const roles = await this.deps.roles.findUserRoles(ctx.actorUserId);
    return roles.includes('DIRECCION') || roles.includes('TESORERIA') || roles.includes('DEV');
  }
}
