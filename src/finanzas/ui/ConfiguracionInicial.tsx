import { useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type Account = { id: string; name: string; currency: string };
type Period = { id: string; code: string };
type SetupPayload = { initialized: boolean; accounts: Account[]; periods: Period[] };

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ConfiguracionInicial({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [payload, setPayload] = useState<SetupPayload | null>(null);
  const [openingDate, setOpeningDate] = useState(today());
  const [periodId, setPeriodId] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getFinanzasAccessToken();
      if (!token) {
        if (!cancelled) setStatus('error');
        return;
      }
      const res = await fetch('/api/finanzas/setup', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) {
        if (!cancelled) setStatus('error');
        return;
      }
      const data: SetupPayload = await res.json();
      if (cancelled) return;
      if (data.initialized) {
        onDone();
        return;
      }
      setPayload(data);
      setPeriodId(data.periods?.[0]?.id ?? '');
      setStatus('ready');
    })().catch(() => {
      if (!cancelled) setStatus('error');
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const balances = (payload?.accounts ?? []).map((a) => ({
      accountId: a.id,
      amount: (amounts[a.id] ?? '').trim(),
    }));
    const res = await fetch('/api/finanzas/opening', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ openingDate, periodId, balances }),
    });
    setSubmitting(false);
    if (res.ok) {
      onDone();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo guardar la configuración inicial.');
    }
  }

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando…</div>;
  }
  if (status === 'error' || !payload) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la configuración inicial.</div>;
  }

  const total = (payload.accounts ?? []).reduce((s, a) => s + (Number(amounts[a.id]) || 0), 0);
  const sinPeriodo = payload.periods.length === 0;

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Configuración inicial</h1>
        <p className="mt-1 text-base text-finMuted">
          Cargá cuánta plata hay hoy en cada cuenta para empezar. Las obligaciones existentes se agregan después desde
          "Nueva obligación".
        </p>
      </header>

      {sinPeriodo ? (
        <p className="rounded-lg bg-finDanger/10 px-4 py-3 text-base text-finDanger">
          No hay un período contable abierto. Creá uno antes de empezar.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {field('Fecha de inicio', (
            <input className={inputClass} type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} required />
          ))}
          {field('Período', (
            <select className={inputClass} value={periodId} onChange={(e) => setPeriodId(e.target.value)} required>
              <option value="">Elegí…</option>
              {payload.periods.map((p) => (
                <option key={p.id} value={p.id}>{p.code}</option>
              ))}
            </select>
          ))}

          <div className="rounded-xl border border-finBorder bg-finSurface p-5">
            <p className="mb-3 text-base font-semibold text-finText">Saldo inicial por cuenta</p>
            <div className="space-y-3">
              {payload.accounts.map((a) => (
                <div key={a.id}>
                  <label className="mb-1 block text-sm font-medium text-finMuted">{a.name}</label>
                  <input
                    className={inputClass}
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={amounts[a.id] ?? ''}
                    onChange={(e) => setAmounts((prev) => ({ ...prev, [a.id]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <p className="mt-3 border-t border-finBorder pt-3 text-base text-finMuted">
              Total: <span className="font-semibold text-finText">${total.toFixed(2)}</span>
            </p>
          </div>

          {error && <p role="alert" className="rounded-lg bg-finDanger/10 px-3 py-2 text-base text-finDanger">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
          >
            {submitting ? 'Guardando…' : 'Guardar y empezar'}
          </button>
        </form>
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
