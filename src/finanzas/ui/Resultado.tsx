import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type Money = { amount: string; currency: string };
type Period = { id: string; code: string; status: string };
type Line = { code: string; name: string; nature: string; net: Money };
type Statement = {
  periodId: string;
  currency: string;
  totalIncome: Money;
  totalExpense: Money;
  net: Money;
  lines: Line[];
};

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText focus:border-finAccent focus:outline-none';

function formatMoney(m: Money): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: m.currency,
    minimumFractionDigits: 2,
  }).format(Number(m.amount));
}

export function Resultado() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [periods, setPeriods] = useState<Period[]>([]);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [periodId, setPeriodId] = useState('');

  const load = useCallback(async (pid?: string) => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const url = pid ? `/api/finanzas/resultado?periodId=${encodeURIComponent(pid)}` : '/api/finanzas/resultado';
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setStatus('error');
      return;
    }
    const data = await res.json();
    setPeriods(data.periods ?? []);
    setStatement(data.statement ?? null);
    if (!pid && data.statement) setPeriodId(data.statement.periodId);
    setStatus('ready');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando resultado…</div>;
  }
  if (status === 'error') {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar el resultado.</div>;
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Resultado</h1>
        <p className="mt-1 text-base text-finMuted">Ingresos, gastos y resultado por período.</p>
      </header>

      <div className="mb-6">
        <label className="mb-1 block text-sm font-medium text-finMuted">Período</label>
        <select
          className={inputClass}
          value={periodId}
          onChange={(e) => {
            setPeriodId(e.target.value);
            load(e.target.value);
          }}
        >
          <option value="">Elegí…</option>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>{p.code}</option>
          ))}
        </select>
      </div>

      {!statement ? (
        <p className="text-finMuted">Sin datos para el período elegido.</p>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-finBorder bg-finSurface p-4">
              <p className="text-sm text-finMuted">Ingresos</p>
              <p className="text-xl font-semibold text-finPositive">{formatMoney(statement.totalIncome)}</p>
            </div>
            <div className="rounded-xl border border-finBorder bg-finSurface p-4">
              <p className="text-sm text-finMuted">Gastos</p>
              <p className="text-xl font-semibold text-finDanger">{formatMoney(statement.totalExpense)}</p>
            </div>
            <div className="rounded-xl border border-finBorder bg-finSurface p-4">
              <p className="text-sm text-finMuted">Resultado</p>
              <p className="text-xl font-semibold text-finText">{formatMoney(statement.net)}</p>
            </div>
          </div>

          <ul className="space-y-2">
            {statement.lines.map((l) => (
              <li key={l.code} className="flex items-center justify-between gap-3 rounded-xl border border-finBorder bg-finSurface px-4 py-3">
                <div className="min-w-0">
                  <p className="break-words text-base font-medium text-finText">{l.name}</p>
                  <p className="text-sm text-finMuted">{l.code}</p>
                </div>
                <span className={l.nature === 'INGRESO' ? 'text-finPositive' : 'text-finDanger'}>
                  {formatMoney(l.net)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
