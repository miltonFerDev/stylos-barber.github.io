import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type AccountOption = { id: string; name: string };
type Fund = {
  id: string;
  name: string;
  accountId: string;
  accountName: string;
  currency: string;
  status: string;
  balance: { amount: string; currency: string };
};
type ReservasPayload = { funds: Fund[]; accounts: AccountOption[] };

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(balance: { amount: string; currency: string }): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: balance.currency,
    minimumFractionDigits: 2,
  }).format(Number(balance.amount));
}

export function Apartados() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [payload, setPayload] = useState<ReservasPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Alta
  const [name, setName] = useState('');
  const [accountId, setAccountId] = useState('');
  const [currency, setCurrency] = useState('ARS');
  const [submitting, setSubmitting] = useState(false);

  // Movimientos por fondo: 'ingresar' | 'extraer' | null
  const [actionFor, setActionFor] = useState<string | null>(null);
  const [moveKind, setMoveKind] = useState<'ingresar' | 'extraer'>('ingresar');
  const [moveAmount, setMoveAmount] = useState('');
  const [moveDate, setMoveDate] = useState(today());

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const res = await fetch('/api/finanzas/reservas', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setStatus('error');
      return;
    }
    const data: ReservasPayload = await res.json();
    setPayload(data);
    setStatus('ready');
  }, []);

  useEffect(() => {
    load().catch(() => setStatus('error'));
  }, [load]);

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const res = await fetch('/api/finanzas/reservas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name: name.trim(), accountId, currency }),
    });
    setSubmitting(false);
    if (res.ok) {
      setName('');
      setSuccess('Fondo creado.');
      load();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo crear el fondo.');
    }
  }

  async function onMove(fundId: string) {
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const endpoint = `/api/finanzas/reservas/${fundId}/${moveKind === 'ingresar' ? 'ingresar' : 'extraer'}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ amount: moveAmount, currency, effectiveDate: moveDate }),
    });
    setSubmitting(false);
    if (res.ok) {
      setActionFor(null);
      setMoveAmount('');
      setSuccess(moveKind === 'ingresar' ? 'Dinero apartado.' : 'Dinero liberado.');
      load();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo mover el dinero.');
    }
  }

  async function onAnnul(fundId: string) {
    if (!window.confirm('¿Anular este fondo? Solo se puede si su saldo es cero.')) return;
    setError(null);
    setSuccess(null);
    const token = await getFinanzasAccessToken();
    const res = await fetch(`/api/finanzas/reservas/${fundId}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      setSuccess('Fondo anulado.');
      load();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo anular el fondo.');
    }
  }

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando apartados…</div>;
  }
  if (status === 'error' || !payload) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la pantalla de apartados.</div>;
  }

  const canCreate = name.trim().length > 0 && Boolean(accountId);

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Apartados</h1>
        <p className="mt-1 text-base text-finMuted">
          Fondos de previsión dentro de una cuenta (ej. «Sueldos» en Mercado Pago). La plata queda en la cuenta, solo se reserva.
        </p>
      </header>

      {success && <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">{success}</p>}
      {error && <p role="alert" className="mb-4 rounded-lg bg-finDanger/10 px-4 py-3 text-base text-finDanger">{error}</p>}

      <section className="mb-6 rounded-xl border border-finBorder bg-finSurface p-5">
        <h2 className="mb-3 text-lg font-semibold text-finText">Crear fondo</h2>
        <form onSubmit={onCreate} className="space-y-3">
          {field('Nombre', (
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sueldos, Aguinaldo…" required />
          ))}
          {field('Cuenta', (
            <select className={inputClass} value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
              <option value="">Elegí…</option>
              {payload.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          ))}
          {field('Moneda', (
            <select className={inputClass} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              <option value="ARS">ARS</option>
              <option value="USD">USD</option>
            </select>
          ))}
          <button
            type="submit"
            disabled={submitting || !canCreate}
            className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
          >
            {submitting ? 'Guardando…' : 'Crear fondo'}
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-finText">Fondos</h2>
        {payload.funds.filter((f) => f.status === 'ACTIVO').length === 0 ? (
          <p className="text-finMuted">Sin fondos activos.</p>
        ) : (
          <ul className="space-y-3">
            {payload.funds
              .filter((f) => f.status === 'ACTIVO')
              .map((fund) => (
                <li key={fund.id} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-base font-medium text-finText">{fund.name}</p>
                      <p className="text-sm text-finMuted">{fund.accountName} · {formatMoney(fund.balance)}</p>
                    </div>
                    <div className="flex shrink-0 gap-2">
                      <button
                        type="button"
                        onClick={() => { setActionFor(actionFor === fund.id ? null : fund.id); setMoveKind('ingresar'); setMoveAmount(''); setMoveDate(today()); }}
                        className="min-h-12 rounded-lg border border-finBorder px-3 text-base font-semibold text-finAccent hover:bg-finAccent/10"
                      >
                        Ingresar
                      </button>
                      <button
                        type="button"
                        onClick={() => { setActionFor(actionFor === fund.id ? null : fund.id); setMoveKind('extraer'); setMoveAmount(''); setMoveDate(today()); }}
                        className="min-h-12 rounded-lg border border-finBorder px-3 text-base font-semibold text-finText hover:bg-finBorder/60"
                      >
                        Extraer
                      </button>
                      <button
                        type="button"
                        onClick={() => onAnnul(fund.id)}
                        className="min-h-12 rounded-lg border border-finBorder px-3 text-base font-semibold text-finDanger hover:bg-finDanger/10"
                      >
                        Anular
                      </button>
                    </div>
                  </div>

                  {actionFor === fund.id && (
                    <form
                      className="mt-3 space-y-3 border-t border-finBorder pt-3"
                      onSubmit={(e) => { e.preventDefault(); onMove(fund.id); }}
                    >
                      {field(moveKind === 'ingresar' ? 'Monto a apartar' : 'Monto a liberar', (
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={moveAmount}
                          onChange={(e) => setMoveAmount(e.target.value)}
                          required
                        />
                      ))}
                      {field('Fecha', (
                        <input className={inputClass} type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} required />
                      ))}
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={submitting || Number(moveAmount) <= 0}
                          className="min-h-12 flex-1 rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
                        >
                          {submitting ? 'Guardando…' : moveKind === 'ingresar' ? 'Confirmar ingreso' : 'Confirmar extracción'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActionFor(null)}
                          className="min-h-12 rounded-lg border border-finBorder px-4 py-3 text-base font-semibold text-finMuted hover:text-finText"
                        >
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              ))}
          </ul>
        )}
      </section>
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
