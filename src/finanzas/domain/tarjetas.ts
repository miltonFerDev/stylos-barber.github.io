import { toMinor } from './money';
import type { Money, UserId } from './types';

export type TarjetaKind = 'VENTA' | 'LIQUIDACION';

export type Tarjeta = {
  id: string;
  kind: TarjetaKind;
  accountId: string | null;
  resultLineCode: string | null;
  effectiveDate: string;
  amount: Money;
  status: 'CONFIRMADO' | 'REVERTIDO';
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
};

/** Saldo pendiente de liquidar (minor): Σ ventas − Σ liquidaciones. */
export function pendingToLiquidate(tarjetas: Tarjeta[]): bigint {
  return tarjetas.reduce((pending, t) => {
    if (t.status !== 'CONFIRMADO') return pending;
    const minor = toMinor(t.amount);
    return t.kind === 'VENTA' ? pending + minor : pending - minor;
  }, 0n);
}
