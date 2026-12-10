import { isValidMoneyAmount, toMinor } from '../../domain/money';
import type { Money, UserId } from '../../domain/types';

export type CierreStatus = 'BORRADOR' | 'CONFIRMADO';

export type CategoriasSeleccion = {
  servicios: boolean;
  productos: boolean;
};

/**
 * Declaración consolidada de una jornada. Un solo cierre por jornada
 * (decision cerrada): ante error se corrige, no se crea otro.
 */
export type Cierre = {
  id: string;
  jornada: string; // 'YYYY-MM-DD'
  categorias: CategoriasSeleccion;
  status: CierreStatus;
  version: number;
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
  confirmedAt: string | null;
};

/**
 * Importes de pago declarados por integrante. Compartido entre el input del
 * comando y el registro persistido, para que las funciones puras sirvan a ambos.
 */
export type ImportesPago = {
  base: Money;
  comision: Money;
  propina: Money;
  efectivo: Money;
  transferencia: Money;
};

/**
 * Registro por integrante dentro de un cierre. base/comision/propina son
 * totales conjuntos (no desglosados por categoría). El pago (efectivo +
 * transferencia) vive embebido aquí (1:1); los valores derivados se calculan,
 * no se persisten.
 */
export type IntegranteCierre = ImportesPago & {
  id: string;
  cierreId: string;
  integranteId: string;
  categorias: CategoriasSeleccion;
  coincide: boolean | null; // null = sin responder
  motivo: string | null;
};

export type MovimientoTipo = 'INGRESO' | 'EGRESO';

/** Movimiento adicional de la jornada (C4 ingresos / C5 egresos). */
export type Movimiento = {
  id: string;
  cierreId: string;
  tipo: MovimientoTipo;
  monto: Money;
  concepto: string;
};

/** Importe monetario con formato válido y no negativo (sin float, sin NaN). */
export function esImporteNoNegativo(money: Money): boolean {
  return isValidMoneyAmount(money.amount) && toMinor(money) >= 0n;
}

/**
 * Porcentaje observado `comision / base * 100`. Informativo; `null` = "No
 * calculable" cuando la base es cero o negativa (no se divide por cero).
 */
export function porcentajeObservado(base: Money, comision: Money): number | null {
  const b = toMinor(base);
  if (b <= 0n) return null;
  return (Number(toMinor(comision)) / Number(b)) * 100;
}

/** Importe a liquidar = base + comision + propina (decision cerrada). */
export function importeALiquidar(i: ImportesPago): bigint {
  return toMinor(i.base) + toMinor(i.comision) + toMinor(i.propina);
}

/** Total pagado = efectivo + transferencia. */
export function totalPagado(i: ImportesPago): bigint {
  return toMinor(i.efectivo) + toMinor(i.transferencia);
}

/** Diferencia de pago = a liquidar − total pagado. Debe ser 0 para confirmar. */
export function diferenciaPago(i: ImportesPago): bigint {
  return importeALiquidar(i) - totalPagado(i);
}
