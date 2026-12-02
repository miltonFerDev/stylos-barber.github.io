import { useMemo } from 'react';
import type { AvailabilityReport, ObligationsReport } from '../application/reports-service';
import { useFinanzasFetch } from './useFinanzasFetch';

type Money = { amount: string; currency: string };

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

type DashboardData = { availability: AvailabilityReport; obligations: ObligationsReport; dailyStatus: DailyStatus };

type DailyStatus = {
  incomeToday: Money;
  commissionsToday: Money;
  lastClosingDate: string | null;
};

// Formatea una fecha YYYY-MM-DD en hora local (new Date('YYYY-MM-DD') parsea en UTC y
// en Argentina queda un día corrido).
function formatClosingDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function TableroDireccion() {
  const { status, data } = useFinanzasFetch<DashboardData>('/api/finanzas/dashboard');

  const overdueFirst = useMemo(() => {
    if (!data) return [];
    return [...data.obligations.lines].sort((a, b) => Number(b.isOverdue) - Number(a.isOverdue));
  }, [data]);

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando tablero…</div>;
  }
  if (status === 'unauthenticated') {
    return (
      <div className="p-8 text-center">
        <p className="mb-2 text-lg text-finText">Finanzas de Stylo's Barber</p>
        <p className="text-finMuted">Iniciá sesión para ver el tablero.</p>
      </div>
    );
  }
  if (status === 'error' || !data) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar el tablero.</div>;
  }

  const { availability, obligations, dailyStatus } = data;

  const netAvailable: Money = {
    amount: (Number(availability.totalAvailable.amount) - Number(obligations.pendingTotal.amount)).toFixed(2),
    currency: availability.totalAvailable.currency,
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Tablero</h1>
        <p className="mt-1 text-base text-finMuted">Disponibilidad y obligaciones · <a href="/finanzas/ayuda" className="text-finAccent underline">Ver ayuda</a></p>
      </header>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-finText">Hoy</h2>
        <dl className="space-y-2 rounded-xl border border-finBorder bg-finSurface p-5">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-base text-finMuted">Ingresos de hoy</dt>
            <dd className="text-base font-semibold text-finText">{formatMoney(dailyStatus.incomeToday)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-base text-finMuted">Comisiones de hoy</dt>
            <dd className="text-base font-semibold text-finText">{formatMoney(dailyStatus.commissionsToday)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-base text-finMuted">Último cierre</dt>
            <dd className="text-base font-semibold text-finText">
              {dailyStatus.lastClosingDate ? formatClosingDate(dailyStatus.lastClosingDate) : 'Sin cierres'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-finText">Disponibilidad</h2>
        <div className="rounded-xl border border-finBorder bg-finSurface p-5">
          <p className="text-4xl font-bold text-finPositive">
            {formatMoney(availability.totalAvailable)}
          </p>
          <p className="mt-1 text-base text-finMuted">Total disponible</p>
          <p className="mt-3 border-t border-finBorder pt-3 text-2xl font-bold text-finText">
            {formatMoney(netAvailable)}
          </p>
          <p className="mt-1 text-base text-finMuted">
            Disponible neto · descontando {formatMoney(obligations.pendingTotal)} de obligaciones
          </p>
        </div>

        <ul className="mt-3 space-y-2">
          {availability.lines
            .filter((l) => l.ownership === 'PROPIA' && l.isAvailable)
            .map((line) => (
            <li
              key={line.accountId}
              className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-finBorder bg-finSurface px-4 py-3"
            >
              <div className="min-w-0">
                <span className="block break-words text-base font-medium text-finText">
                  {line.name}
                </span>
                {Number(line.reserved.amount) > 0 && (
                  <span className="block text-sm text-finMuted">
                    Apartado {formatMoney(line.reserved)}
                  </span>
                )}
              </div>
              <span className={line.isAvailable ? 'text-finText' : 'text-finMuted'}>
                {formatMoney(line.balance)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-finText">Obligaciones</h2>
        {overdueFirst.length === 0 ? (
          <p className="text-finMuted">Sin obligaciones cargadas.</p>
        ) : (
          <ul className="space-y-2">
            {overdueFirst.map((o) => (
              <li
                key={o.id}
                className="flex min-h-12 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-finBorder bg-finSurface px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="break-words text-base font-medium text-finText">{o.concept}</p>
                  <p className="text-base text-finMuted">{formatDate(o.dueDate)}</p>
                </div>
                <span className={o.isOverdue ? 'font-semibold text-finDanger' : 'text-finText'}>
                  {formatMoney(o.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
