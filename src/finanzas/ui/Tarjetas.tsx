import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type Money = { amount: string; currency: string };
type Account = { id: string; name: string; currency: string };
type Period = { id: string; code: string };
type RecordItem = { id: string; effectiveDate: string; amount: Money; kind: 'VENTA' | 'LIQUIDACION' };
type TarjetasPayload = { accounts: Account[]; periods: Period[]; pending: Money; records: RecordItem[] };

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(m: Money): string {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: m.currency, minimumFractionDigits: 2 }).format(Number(m.amount));
}

function formatDate(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function Tarjetas() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [payload, setPayload] = useState<TarjetasPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Venta
  const [tipo, setTipo] = useState<'servicios' | 'productos'>('servicios');
  const [ventaAmount, setVentaAmount] = useState('');
  const [ventaDate, setVentaDate] = useState(today());
  const [ventaPeriodId, setVentaPeriodId] = useState('');

  // Liquidación
  const [liqAccountId, setLiqAccountId] = useState('');
  const [liqAmount, setLiqAmount] = useState('');
  const [liqDate, setLiqDate] = useState(today());
  const [liqPeriodId, setLiqPeriodId] = useState('');

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const res = await fetch('/api/finanzas/tarjetas', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setStatus('error');
      return;
    }
    const data: TarjetasPayload = await res.json();
    setPayload(data);
    setVentaPeriodId((prev) => prev || (data.periods?.[0]?.id ?? ''));
    setLiqPeriodId((prev) => prev || (data.periods?.[0]?.id ?? ''));
    setStatus('ready');
  }, []);

  useEffect(() => {
    load().catch(() => setStatus('error'));
  }, [load]);

  async function submit(endpoint: string, body: Record<string, unknown>, okMsg: string) {
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify(body),
    });
    setSubmitting(false);
    if (res.ok) {
      setSuccess(okMsg);
      load();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo registrar.');
    }
  }

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando tarjetas…</div>;
  }
  if (status === 'error' || !payload) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la pantalla de tarjetas.</div>;
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Tarjetas a liquidar</h1>
        <p className="mt-1 text-base text-finMuted">
          La venta con tarjeta es ingreso hoy, pero la plata entra al banco recién al liquidar.
        </p>
      </header>

      <div className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <p className="text-base text-finMuted">Pendiente de liquidar (te debe la terminal)</p>
        <p className="text-3xl font-bold text-finText">{formatMoney(payload.pending)}</p>
      </div>

      {success && <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">{success}</p>}
      {error && <p role="alert" className="mb-4 rounded-lg bg-finDanger/10 px-4 py-3 text-base text-finDanger">{error}</p>}

      <section className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <h2 className="mb-3 text-lg font-semibold text-finText">Registrar venta con tarjeta</h2>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit('/api/finanzas/tarjetas/venta', { tipo, amount: ventaAmount, currency: 'ARS', effectiveDate: ventaDate, periodId: ventaPeriodId }, 'Venta registrada.')
              .then(() => setVentaAmount(''));
          }}
        >
          {field('Tipo', (
            <select className={inputClass} value={tipo} onChange={(e) => setTipo(e.target.value as 'servicios' | 'productos')}>
              <option value="servicios">Servicios (cortes)</option>
              <option value="productos">Productos</option>
            </select>
          ))}
          {field('Monto de la venta', (
            <input className={inputClass} type="number" min="0" step="0.01" inputMode="decimal" value={ventaAmount} onChange={(e) => setVentaAmount(e.target.value)} required />
          ))}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field('Fecha', <input className={inputClass} type="date" value={ventaDate} onChange={(e) => setVentaDate(e.target.value)} required />)}
            {field('Período', (
              <select className={inputClass} value={ventaPeriodId} onChange={(e) => setVentaPeriodId(e.target.value)} required>
                {payload.periods.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
              </select>
            ))}
          </div>
          <button type="submit" disabled={submitting || !(Number(ventaAmount) > 0)} className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white hover:bg-finAccentHover disabled:opacity-50">
            {submitting ? 'Guardando…' : 'Registrar venta'}
          </button>
        </form>
      </section>

      <section className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <h2 className="mb-3 text-lg font-semibold text-finText">Liquidar (la plata entra al banco)</h2>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit('/api/finanzas/tarjetas/liquidar', { accountId: liqAccountId, amount: liqAmount, currency: 'ARS', effectiveDate: liqDate, periodId: liqPeriodId }, 'Liquidación registrada.')
              .then(() => setLiqAmount(''));
          }}
        >
          {field('Cuenta de destino', (
            <select className={inputClass} value={liqAccountId} onChange={(e) => setLiqAccountId(e.target.value)} required>
              <option value="">Elegí…</option>
              {payload.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ))}
          {field('Monto liquidado', (
            <input className={inputClass} type="number" min="0" step="0.01" inputMode="decimal" max={Number(payload.pending.amount)} value={liqAmount} onChange={(e) => setLiqAmount(e.target.value)} required />
          ))}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field('Fecha', <input className={inputClass} type="date" value={liqDate} onChange={(e) => setLiqDate(e.target.value)} required />)}
            {field('Período', (
              <select className={inputClass} value={liqPeriodId} onChange={(e) => setLiqPeriodId(e.target.value)} required>
                {payload.periods.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
              </select>
            ))}
          </div>
          <button type="submit" disabled={submitting || !liqAccountId || !(Number(liqAmount) > 0)} className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white hover:bg-finAccentHover disabled:opacity-50">
            {submitting ? 'Guardando…' : 'Liquidar'}
          </button>
        </form>
      </section>

      {payload.records.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-semibold text-finText">Últimos movimientos</h2>
          <ul className="space-y-2">
            {[...payload.records].reverse().map((r) => (
              <li key={r.id} className="flex items-center justify-between rounded-xl border border-finBorder bg-finSurface px-4 py-3">
                <span className="text-base font-medium text-finText">
                  {formatDate(r.effectiveDate)} · {r.kind === 'VENTA' ? 'Venta' : 'Liquidación'}
                </span>
                <span className={r.kind === 'VENTA' ? 'text-finText font-semibold' : 'text-finPositive font-semibold'}>
                  {formatMoney(r.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function field(label: string, children: React.ReactNode) {
  return (
    <div>
      <label className="mb-1 block text-base font-medium text-finText">{label}</label>
      {children}
    </div>
  );
}
