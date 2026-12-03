import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type Money = { amount: string; currency: string };
type Account = { id: string; name: string; currency: string };
type Period = { id: string; code: string };
type RecordItem = { id: string; effectiveDate: string; amount: Money; kind: 'RECAUDACION' | 'RENDICION' };
type RecaudacionesPayload = { accounts: Account[]; periods: Period[]; pending: Money; records: RecordItem[] };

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

export function Recaudaciones() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [payload, setPayload] = useState<RecaudacionesPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Recaudación
  const [recAccountId, setRecAccountId] = useState('');
  const [recAmount, setRecAmount] = useState('');
  const [recDate, setRecDate] = useState(today());
  const [recPeriodId, setRecPeriodId] = useState('');

  // Rendición
  const [renAccountId, setRenAccountId] = useState('');
  const [renAmount, setRenAmount] = useState('');
  const [renDate, setRenDate] = useState(today());
  const [renPeriodId, setRenPeriodId] = useState('');

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const res = await fetch('/api/finanzas/recaudaciones', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setStatus('error');
      return;
    }
    const data: RecaudacionesPayload = await res.json();
    setPayload(data);
    setRecPeriodId((prev) => prev || (data.periods?.[0]?.id ?? ''));
    setRenPeriodId((prev) => prev || (data.periods?.[0]?.id ?? ''));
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
    return <div className="p-8 text-center text-finMuted">Cargando recaudaciones…</div>;
  }
  if (status === 'error' || !payload) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la pantalla de recaudaciones.</div>;
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Recaudaciones</h1>
        <p className="mt-1 text-base text-finMuted">
          Estacionamiento medido: el 90% se rinde a la municipalidad y el 10% queda de comisión.
        </p>
      </header>

      <div className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <p className="text-base text-finMuted">Pendiente de rendir</p>
        <p className="text-3xl font-bold text-finText">{formatMoney(payload.pending)}</p>
      </div>

      {success && <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">{success}</p>}
      {error && <p role="alert" className="mb-4 rounded-lg bg-finDanger/10 px-4 py-3 text-base text-finDanger">{error}</p>}

      <section className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <h2 className="mb-3 text-lg font-semibold text-finText">Registrar recaudación</h2>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit('/api/finanzas/recaudaciones/registrar', { accountId: recAccountId, amount: recAmount, currency: 'ARS', effectiveDate: recDate, periodId: recPeriodId }, 'Recaudación registrada.')
              .then(() => setRecAmount(''));
          }}
        >
          {field('Cuenta', (
            <select className={inputClass} value={recAccountId} onChange={(e) => setRecAccountId(e.target.value)} required>
              <option value="">Elegí…</option>
              {payload.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ))}
          {field('Monto total cobrado', (
            <input className={inputClass} type="number" min="0" step="0.01" inputMode="decimal" value={recAmount} onChange={(e) => setRecAmount(e.target.value)} required />
          ))}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field('Fecha', <input className={inputClass} type="date" value={recDate} onChange={(e) => setRecDate(e.target.value)} required />)}
            {field('Período', (
              <select className={inputClass} value={recPeriodId} onChange={(e) => setRecPeriodId(e.target.value)} required>
                {payload.periods.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
              </select>
            ))}
          </div>
          <button type="submit" disabled={submitting || !recAccountId || !(Number(recAmount) > 0)} className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white hover:bg-finAccentHover disabled:opacity-50">
            {submitting ? 'Guardando…' : 'Registrar recaudación'}
          </button>
        </form>
      </section>

      <section className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <h2 className="mb-3 text-lg font-semibold text-finText">Rendir a la municipalidad</h2>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit('/api/finanzas/recaudaciones/rendir', { accountId: renAccountId, amount: renAmount, currency: 'ARS', effectiveDate: renDate, periodId: renPeriodId }, 'Rendición registrada.')
              .then(() => setRenAmount(''));
          }}
        >
          {field('Cuenta', (
            <select className={inputClass} value={renAccountId} onChange={(e) => setRenAccountId(e.target.value)} required>
              <option value="">Elegí…</option>
              {payload.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          ))}
          {field('Monto a rendir', (
            <input className={inputClass} type="number" min="0" step="0.01" inputMode="decimal" max={Number(payload.pending.amount)} value={renAmount} onChange={(e) => setRenAmount(e.target.value)} required />
          ))}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {field('Fecha', <input className={inputClass} type="date" value={renDate} onChange={(e) => setRenDate(e.target.value)} required />)}
            {field('Período', (
              <select className={inputClass} value={renPeriodId} onChange={(e) => setRenPeriodId(e.target.value)} required>
                {payload.periods.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
              </select>
            ))}
          </div>
          <button type="submit" disabled={submitting || !renAccountId || !(Number(renAmount) > 0)} className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white hover:bg-finAccentHover disabled:opacity-50">
            {submitting ? 'Guardando…' : 'Rendir'}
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
                  {formatDate(r.effectiveDate)} · {r.kind === 'RECAUDACION' ? 'Recaudación' : 'Rendición'}
                </span>
                <span className={r.kind === 'RECAUDACION' ? 'text-finPositive font-semibold' : 'text-finDanger font-semibold'}>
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
