import { useFinanzasFetch } from './useFinanzasFetch';

type AuditEvent = {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId: string | null;
  occurredAt: string;
  reason: string | null;
};

type AuditoriaData = { events: AuditEvent[] };

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function Auditoria() {
  const { status, data } = useFinanzasFetch<AuditoriaData>('/api/finanzas/auditoria');

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando auditoría…</div>;
  }
  if (status === 'unauthenticated' || status === 'error' || !data) {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la auditoría.</div>;
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Auditoría</h1>
        <p className="mt-1 text-base text-finMuted">Registro de las acciones realizadas en Finanzas.</p>
      </header>

      {data.events.length === 0 ? (
        <p className="text-finMuted">Sin eventos registrados.</p>
      ) : (
        <ul className="space-y-2">
          {data.events.map((e) => (
            <li key={e.id} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <div className="min-w-0">
                  <p className="break-words text-base font-medium text-finText">{e.action}</p>
                  <p className="text-sm text-finMuted">
                    {e.entityType} · {e.entityId.slice(0, 8)}
                    {e.reason ? ` · motivo: ${e.reason}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-sm text-finMuted">{formatDate(e.occurredAt)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
