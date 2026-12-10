import { useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../../presentation/client';

type AuditEvent = {
  id: string;
  action: string;
  actorUserId: string | null;
  occurredAt: string;
  reason: string | null;
  details?: { valorAnterior: unknown; valorNuevo: unknown } | null;
};

const ACTION_LABELS: Record<string, string> = {
  ARQUEO_CREADO: 'Creación',
  ARQUEO_CORREGIDO: 'Corrección',
  CIERRE_CONFIRMADO: 'Confirmación',
  CIERRE_CORREGIDO: 'Corrección',
};

/** Trazabilidad de un arqueo/cierre vía audit_events (append-only). */
export function Historial({ registroId }: { registroId: string }) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = await getFinanzasAccessToken();
      if (!token) {
        if (!cancelled) setLoading(false);
        return;
      }
      const res = await fetch(`/api/evidencia/historial?registro=${encodeURIComponent(registroId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!cancelled) {
        if (res.ok) {
          const data = await res.json();
          setEvents(data.historial ?? []);
        }
        setLoading(false);
      }
    })().catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [registroId]);

  if (loading) return <p className="text-finMuted">Cargando historial…</p>;
  if (events.length === 0) return <p className="text-finMuted">Sin cambios registrados.</p>;

  return (
    <ul className="space-y-2">
      {events.map((e) => (
        <li key={e.id} className="rounded-lg border border-finBorder bg-finSurface px-3 py-2 text-sm">
          <p className="font-medium text-finText">
            {ACTION_LABELS[e.action] ?? e.action} · {new Date(e.occurredAt).toLocaleString('es-AR')}
          </p>
          {e.reason && <p className="text-finMuted">Motivo: {e.reason}</p>}
          {e.details && (
            <pre className="mt-1 overflow-x-auto text-xs text-finMuted">{JSON.stringify(e.details, null, 2)}</pre>
          )}
        </li>
      ))}
    </ul>
  );
}
