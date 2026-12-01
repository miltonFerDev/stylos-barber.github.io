export type AccountingPeriodStatus = 'ABIERTO' | 'EN_REVISION' | 'CERRADO';

export type AccountingPeriod = {
  id: string;
  code: string;
  startsOn: string;
  endsOn: string;
  status: AccountingPeriodStatus;
};

export function isPeriodOpen(period: AccountingPeriod): boolean {
  return period.status === 'ABIERTO';
}

export function isPeriodClosed(period: AccountingPeriod): boolean {
  return period.status === 'CERRADO';
}

/** Código del período contable del mes (YYYY-MM) al que pertenece una fecha ISO. */
export function monthPeriodCode(iso: string): string {
  return iso.slice(0, 7);
}

/** Primer y último día del mes (YYYY-MM-DD) al que pertenece una fecha ISO. */
export function monthBounds(iso: string): { startsOn: string; endsOn: string } {
  const code = iso.slice(0, 7);
  const [year, month] = code.split('-').map(Number);
  // day 0 del mes siguiente = último día del mes actual (maneja bisiestos).
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startsOn: `${code}-01`,
    endsOn: `${code}-${String(lastDay).padStart(2, '0')}`,
  };
}
