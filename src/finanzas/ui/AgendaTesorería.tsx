import { useMemo, useState } from 'react';
import type { ObligationLine, ObligationsReport } from '../application/reports-service';
import { getFinanzasAccessToken } from '../presentation/client';
import { useFinanzasFetch } from './useFinanzasFetch';

type Money = { amount: string; currency: string };

const ACTIVE_STATUSES = new Set(['PENDIENTE', 'PROGRAMADA', 'PARCIAL', 'VENCIDA']);
const ANNULLABLE_STATUSES = new Set(['PENDIENTE', 'PROGRAMADA']);
const PRIORITY_ORDER: Record<string, number> = { P1: 0, P2: 1, P3: 2, P4: 3 };

function formatMoney(m: Money): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: m.currency,
    minimumFractionDigits: 2,
  }).format(Number(m.amount));
}

function formatDate(iso: string): string {
  return new Date(iso + 'T00:00:00').toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function sortAgenda(lines: ObligationLine[]): ObligationLine[] {
  return [...lines].sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) ||
      (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9)
  );
}

function ObligacionItem({ o, onAnnuled }: { o: ObligationLine; onAnnuled: () => void }) {
  const [anulando, setAnulando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmAmount, setConfirmAmount] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doAnular() {
    setError(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const res = await fetch(`/api/finanzas/obligaciones/${o.id}/anular`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ reason: reason.trim() }),
    });
    setSubmitting(false);
    if (res.ok) {
      setAnulando(false);
      onAnnuled();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo anular la obligación.');
    }
  }

  async function doConfirmar() {
    setError(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const res = await fetch(`/api/finanzas/obligaciones/${o.id}/confirmar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token ?? ''}` },
      body: JSON.stringify({ amount: confirmAmount.trim() }),
    });
    setSubmitting(false);
    if (res.ok) {
      setConfirmando(false);
      onAnnuled();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo confirmar el monto.');
    }
  }

  const annullable = ANNULLABLE_STATUSES.has(o.status);
  const confirmable = o.isEstimated && annullable;

  return (
    <li className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="break-words text-base font-medium text-finText">{o.concept}</p>
          <p className="text-base text-finMuted">
            vence {formatDate(o.dueDate)}
            {o.expectedPaymentDate ? ` · pagar ${formatDate(o.expectedPaymentDate)}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <span className="rounded-full border border-finBorder px-2.5 py-0.5 text-sm font-semibold text-finText">
            Prioridad {o.priority}
          </span>
          <span className={o.isOverdue ? 'font-semibold text-finDanger' : 'text-finText'}>
            {formatMoney(o.amount)}
          </span>
          {annullable && !anulando && (
            <button
              type="button"
              onClick={() => {
                setAnulando(true);
                setReason('');
                setError(null);
              }}
              className="rounded-lg border border-finBorder px-2.5 py-1 text-sm font-semibold text-finDanger transition-colors hover:bg-finDanger/10"
            >
              Anular
            </button>
          )}
          {confirmable && !confirmando && (
            <button
              type="button"
              onClick={() => {
                setConfirmando(true);
                setConfirmAmount('');
                setError(null);
              }}
              className="rounded-lg border border-finBorder px-2.5 py-1 text-sm font-semibold text-finAccent transition-colors hover:bg-finAccent/10"
            >
              Confirmar monto
            </button>
          )}
        </div>
      </div>

      {anulando && (
        <div className="mt-3 space-y-2 border-t border-finBorder pt-3">
          <input
            className="w-full rounded-lg border border-finBorder bg-finSurface px-3 py-2 text-sm text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none"
            placeholder="Motivo de la anulación (obligatorio)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p role="alert" className="text-sm text-finDanger">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting || reason.trim().length === 0}
              onClick={doAnular}
              className="min-h-10 flex-1 rounded-lg bg-finDanger px-3 text-sm font-semibold text-white transition-colors hover:bg-finDanger/90 disabled:opacity-50"
            >
              {submitting ? 'Anulando…' : 'Confirmar anulación'}
            </button>
            <button
              type="button"
              onClick={() => setAnulando(false)}
              className="min-h-10 rounded-lg border border-finBorder px-3 text-sm font-semibold text-finMuted transition-colors hover:text-finText"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {confirmando && (
        <div className="mt-3 space-y-2 border-t border-finBorder pt-3">
          <input
            className="w-full rounded-lg border border-finBorder bg-finSurface px-3 py-2 text-sm text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="Monto definitivo"
            value={confirmAmount}
            onChange={(e) => setConfirmAmount(e.target.value)}
          />
          {error && <p role="alert" className="text-sm text-finDanger">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={submitting || Number(confirmAmount) <= 0}
              onClick={doConfirmar}
              className="min-h-10 flex-1 rounded-lg bg-finAccent px-3 text-sm font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
            >
              {submitting ? 'Confirmando…' : 'Confirmar monto'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmando(false)}
              className="min-h-10 rounded-lg border border-finBorder px-3 text-sm font-semibold text-finMuted transition-colors hover:text-finText"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

type AgendaData = { obligations: ObligationsReport };

export function AgendaTesorería() {
  const { status, data, reload } = useFinanzasFetch<AgendaData>('/api/finanzas/agenda');

  const { vencidas, proximas } = useMemo(() => {
    if (!data) return { vencidas: [], proximas: [] };
    const active = sortAgenda(data.obligations.lines.filter((o) => ACTIVE_STATUSES.has(o.status)));
    return {
      vencidas: active.filter((o) => o.isOverdue),
      proximas: active.filter((o) => !o.isOverdue),
    };
  }, [data]);

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando agenda…</div>;
  }
  if (status === 'unauthenticated') {
    return (
      <div className="p-8 text-center">
        <p className="mb-2 text-lg text-finText">Finanzas de Stylo's Barber</p>
        <p className="text-finMuted">Iniciá sesión para ver la agenda.</p>
      </div>
    );
  }
  if (status === 'error' || !data) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la agenda.</div>;
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Agenda</h1>
        <p className="mt-1 text-base text-finMuted">Vencimientos ordenados por fecha y prioridad · <a href="/finanzas/ayuda" className="text-finAccent underline">Ver ayuda</a></p>
      </header>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-finDanger">Vencidas ({vencidas.length})</h2>
        {vencidas.length === 0 ? (
          <p className="text-finMuted">Sin obligaciones vencidas.</p>
        ) : (
          <ul className="space-y-2">
            {vencidas.map((o) => (
              <ObligacionItem key={o.id} o={o} onAnnuled={reload} />
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-finText">Próximas ({proximas.length})</h2>
        {proximas.length === 0 ? (
          <p className="text-finMuted">Sin obligaciones próximas.</p>
        ) : (
          <ul className="space-y-2">
            {proximas.map((o) => (
              <ObligacionItem key={o.id} o={o} onAnnuled={reload} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
