import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

type Period = { id: string; code: string; startsOn: string; endsOn: string; status: string };

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

const STATUS_LABEL: Record<string, string> = {
  ABIERTO: 'Abierto',
  EN_REVISION: 'En revisión',
  CERRADO: 'Cerrado',
};

function statusColor(status: string): string {
  if (status === 'ABIERTO') return 'text-finPositive';
  if (status === 'EN_REVISION') return 'text-finText';
  return 'text-finMuted';
}

export function Periodos() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [periods, setPeriods] = useState<Period[]>([]);
  const [code, setCode] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [reopenFor, setReopenFor] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const res = await fetch('/api/finanzas/periodos', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      setStatus('error');
      return;
    }
    const data = await res.json();
    setPeriods(data.periods);
    setStatus('ready');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function abrir(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const res = await fetch('/api/finanzas/periodos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ code: code.trim(), startsOn, endsOn }),
    });
    setSubmitting(false);
    if (res.ok) {
      setCode('');
      setStartsOn('');
      setEndsOn('');
      load();
    } else {
      const err = await res.json().catch(() => null);
      setFormError(err?.message || 'No se pudo abrir el período.');
    }
  }

  async function accion(periodId: string, accion: string, reason?: string) {
    setActionError(null);
    const token = await getFinanzasAccessToken();
    const res = await fetch(`/api/finanzas/periodos/${periodId}/accion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ accion, reason }),
    });
    if (res.ok) {
      setReopenFor(null);
      setReopenReason('');
      load();
    } else {
      const err = await res.json().catch(() => null);
      setActionError(err?.message || 'No se pudo ejecutar la acción.');
    }
  }

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando períodos…</div>;
  }
  if (status === 'error') {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar los períodos.</div>;
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Períodos contables</h1>
        <p className="mt-1 text-base text-finMuted">Abrí, cerrá y reabrí los períodos del libro.</p>
      </header>

      <form onSubmit={abrir} className="mb-8 space-y-3 rounded-xl border border-finBorder bg-finSurface p-5">
        <p className="text-base font-semibold text-finText">Abrir período</p>
        <div>
          <label className="mb-1 block text-sm font-medium text-finMuted">Código (YYYY-MM)</label>
          <input className={inputClass} value={code} onChange={(e) => setCode(e.target.value)} placeholder="2027-01" required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-finMuted">Inicio</label>
            <input className={inputClass} type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-finMuted">Fin</label>
            <input className={inputClass} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} required />
          </div>
        </div>
        {formError && <p role="alert" className="rounded-lg bg-finDanger/10 px-3 py-2 text-base text-finDanger">{formError}</p>}
        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
        >
          {submitting ? 'Abriendo…' : 'Abrir período'}
        </button>
      </form>

      {actionError && <p role="alert" className="mb-4 rounded-lg bg-finDanger/10 px-3 py-2 text-base text-finDanger">{actionError}</p>}

      <ul className="space-y-2">
        {periods.map((p) => (
          <li key={p.id} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <div className="min-w-0">
                <p className="text-base font-medium text-finText">{p.code}</p>
                <p className="text-sm text-finMuted">
                  {p.startsOn} → {p.endsOn} · <span className={statusColor(p.status)}>{STATUS_LABEL[p.status] ?? p.status}</span>
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {p.status === 'ABIERTO' && (
                  <>
                    <button type="button" onClick={() => accion(p.id, 'revision')} className="rounded-lg border border-finBorder px-2.5 py-1 text-sm font-semibold text-finText hover:bg-finBorder/60">A revisión</button>
                    <button type="button" onClick={() => accion(p.id, 'cerrar')} className="rounded-lg border border-finBorder px-2.5 py-1 text-sm font-semibold text-finText hover:bg-finBorder/60">Cerrar</button>
                  </>
                )}
                {p.status === 'EN_REVISION' && (
                  <button type="button" onClick={() => accion(p.id, 'cerrar')} className="rounded-lg border border-finBorder px-2.5 py-1 text-sm font-semibold text-finText hover:bg-finBorder/60">Cerrar</button>
                )}
                {p.status === 'CERRADO' && (
                  <button type="button" onClick={() => { setReopenFor(p.id); setReopenReason(''); }} className="rounded-lg border border-finBorder px-2.5 py-1 text-sm font-semibold text-finText hover:bg-finBorder/60">Reabrir</button>
                )}
              </div>
            </div>

            {reopenFor === p.id && (
              <div className="mt-3 space-y-2 border-t border-finBorder pt-3">
                <input
                  className={inputClass}
                  placeholder="Motivo de la reapertura (obligatorio)"
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={reopenReason.trim().length === 0}
                    onClick={() => accion(p.id, 'reabrir', reopenReason.trim())}
                    className="min-h-10 flex-1 rounded-lg bg-finAccent px-3 text-sm font-semibold text-white hover:bg-finAccentHover disabled:opacity-50"
                  >
                    Confirmar reapertura
                  </button>
                  <button type="button" onClick={() => setReopenFor(null)} className="min-h-10 rounded-lg border border-finBorder px-3 text-sm font-semibold text-finMuted hover:text-finText">
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
