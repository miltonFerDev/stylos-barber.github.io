import { useState } from 'react';
import { getFinanzasAccessToken } from '../presentation/client';

/**
 * Acción de reinicio (destructiva): confirma escribiendo "reiniciar" y llama
 * al endpoint. El endpoint valida permisos (solo DIRECCION).
 */
export function ReiniciarRegistros() {
  const [confirming, setConfirming] = useState(false);
  const [phrase, setPhrase] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function doReset() {
    setError(null);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const res = await fetch('/api/finanzas/reset', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token ?? ''}` },
    });
    setSubmitting(false);
    if (res.ok) {
      window.location.hash = '';
      window.location.reload();
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo reiniciar.');
    }
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => {
          setConfirming(true);
          setPhrase('');
          setError(null);
        }}
        className="flex w-full items-center rounded-lg px-3 py-2.5 text-base font-semibold text-finDanger transition-colors hover:bg-finDanger/10 cursor-pointer"
      >
        Reiniciar registros
      </button>
    );
  }

  return (
    <div className="space-y-2 rounded-lg bg-finDanger/5 px-3 py-2">
      <p className="text-sm text-finMuted">
        Borra TODA la operación y vuelve a configuración inicial. Irreversible.
      </p>
      <input
        className="w-full rounded-lg border border-finBorder bg-finSurface px-3 py-2 text-sm text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none"
        placeholder='Escribí "reiniciar" para confirmar'
        value={phrase}
        onChange={(e) => setPhrase(e.target.value)}
      />
      {error && <p role="alert" className="text-sm text-finDanger">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={submitting || phrase.trim().toLowerCase() !== 'reiniciar'}
          onClick={doReset}
          className="min-h-10 flex-1 rounded-lg bg-finDanger px-3 text-sm font-semibold text-white transition-colors hover:bg-finDanger/90 disabled:opacity-50"
        >
          {submitting ? 'Reiniciando…' : 'Confirmar reinicio'}
        </button>
        <button
          type="button"
          onClick={() => setConfirming(false)}
          className="min-h-10 rounded-lg border border-finBorder px-3 text-sm font-semibold text-finMuted transition-colors hover:text-finText"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}
