import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type Money = { amount: string; currency: string };
type Account = { id: string; name: string; currency: string; total: Money; reserved: Money; available: Money };
type Period = { id: string; code: string };
type CuentasPayload = { accounts: Account[]; periods: Period[] };

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(m: Money): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: m.currency,
    minimumFractionDigits: 2,
  }).format(Number(m.amount));
}

export function Cuentas() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [payload, setPayload] = useState<CuentasPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Ajuste de saldo
  const [adjustFor, setAdjustFor] = useState<string | null>(null);
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [periodId, setPeriodId] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const res = await fetch('/api/finanzas/cuentas', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setStatus('error');
      return;
    }
    const data: CuentasPayload = await res.json();
    setPayload(data);
    setStatus('ready');
  }, []);

  useEffect(() => {
    load().catch(() => setStatus('error'));
  }, [load]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirming) {
      setError(null);
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    const account = payload?.accounts.find((a) => a.id === adjustFor);
    const token = await getFinanzasAccessToken();
    const res = await fetch('/api/finanzas/cuentas/ajustar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({
        accountId: adjustFor,
        direction,
        amount,
        currency: account?.currency ?? 'ARS',
        effectiveDate: date,
        periodId,
        reason,
      }),
    });
    setSubmitting(false);

    if (res.ok) {
      setAdjustFor(null);
      setAmount('');
      setReason('');
      setSuccess('Saldo ajustado.');
      load();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo ajustar el saldo.');
    }
  }

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando cuentas…</div>;
  }
  if (status === 'error' || !payload) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la pantalla de cuentas.</div>;
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Cuentas</h1>
        <p className="mt-1 text-base text-finMuted">
          Saldo total por cuenta. Si un saldo inicial quedó mal cargado, ajustalo acá (suma o resta contra capital).
        </p>
      </header>

      {success && <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">{success}</p>}
      {error && <p role="alert" className="mb-4 rounded-lg bg-finDanger/10 px-4 py-3 text-base text-finDanger">{error}</p>}

      <ul className="space-y-3">
        {payload.accounts.map((account) => (
          <li key={account.id} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-base font-medium text-finText">{account.name}</p>
                <p className="text-sm text-finMuted">
                  Total {formatMoney(account.total)}
                  {Number(account.reserved.amount) > 0 && ` · Apartado ${formatMoney(account.reserved)}`}
                </p>
                <p className="text-sm text-finMuted">Disponible {formatMoney(account.available)}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdjustFor(adjustFor === account.id ? null : account.id);
                  setDirection('IN');
                  setAmount('');
                  setDate(today());
                  setPeriodId(payload.periods?.[0]?.id ?? '');
                  setReason('');
                  setError(null);
                  setConfirming(false);
                }}
                className="min-h-12 shrink-0 rounded-lg border border-finBorder px-3 text-base font-semibold text-finAccent hover:bg-finAccent/10"
              >
                Ajustar saldo
              </button>
            </div>

            {adjustFor === account.id && (
              <form className="mt-3 space-y-3 border-t border-finBorder pt-3" onSubmit={onSubmit}>
                <div className="flex gap-1 rounded-lg bg-finBorder/40 p-1" role="tablist">
                  {(['IN', 'OUT'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      role="tab"
                      aria-selected={direction === d}
                      onClick={() => setDirection(d)}
                      className={`min-h-11 flex-1 rounded-lg px-3 text-base font-semibold transition-colors ${
                        direction === d ? 'bg-finAccent text-white' : 'text-finMuted hover:text-finText'
                      }`}
                    >
                      {d === 'IN' ? 'Sumar' : 'Restar'}
                    </button>
                  ))}
                </div>
                {field('Monto', (
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                ))}
                {field('Fecha', (
                  <input className={inputClass} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
                ))}
                {field('Período', (
                  <select className={inputClass} value={periodId} onChange={(e) => setPeriodId(e.target.value)} required>
                    <option value="">Elegí…</option>
                    {payload.periods.map((p) => (
                      <option key={p.id} value={p.id}>{p.code}</option>
                    ))}
                  </select>
                ))}
                {field('Motivo', (
                  <input
                    className={inputClass}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Ej. saldo inicial mal cargado"
                    required
                  />
                ))}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={submitting || !Number(amount) || !periodId || !reason.trim()}
                    className="min-h-12 flex-1 rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
                  >
                    {submitting
                      ? 'Guardando…'
                      : confirming
                        ? `¿Confirmás ${direction === 'IN' ? 'sumar' : 'restar'} $${Number(amount).toFixed(2)}?`
                        : direction === 'IN'
                          ? 'Sumar al saldo'
                          : 'Restar del saldo'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustFor(null)}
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
