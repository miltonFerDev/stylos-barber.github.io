import type { Money, UserId } from '../../domain/types';

export type ArqueoStatus = 'CONFIRMADO';

/**
 * Conteo puntual de cantidades e importes con traspaso de custodia.
 * Autónomo e independiente del cierre diario contable (`daily_closings`).
 * Puede haber múltiples arqueos por jornada.
 */
export type Arqueo = {
  id: string;
  jornada: string; // 'YYYY-MM-DD'
  servicios: number; // cantidad entera >= 0
  productos: number; // cantidad entera >= 0
  efectivo: Money;
  billetera: Money;
  tarjetas: Money;
  entregaIntegranteId: string;
  recibeIntegranteId: string;
  status: ArqueoStatus;
  version: number;
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
};

/** Cantidades de servicios/productos: enteras y no negativas. */
export function esCantidadValida(n: number): boolean {
  return Number.isInteger(n) && n >= 0;
}
