import { useEffect, useRef, useState } from 'react';

const POLL_MS = 60_000;

/**
 * Avisa si el build desplegado cambió mientras la app está abierta.
 * Compara el id de build del endpoint contra el de este bundle y, si
 * difieren, muestra un banner para recargar.
 */
export function VersionBanner() {
  const [show, setShow] = useState(false);
  const dismissedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      try {
        const res = await fetch('/api/finanzas/version', { cache: 'no-store' });
        if (!res.ok) return;
        const { version } = (await res.json()) as { version: string };
        if (version !== __FINANZAS_BUILD_ID__ && !cancelled && !dismissedRef.current) {
          setShow(true);
        }
      } catch {
        // sin red: ignorar
      }
    }

    check();
    const id = setInterval(check, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  if (!show) return null;

  return (
    <div className="fixed inset-x-0 top-0 z-50 flex items-center justify-between gap-3 bg-finAccent px-4 py-2 text-white shadow-lg">
      <span className="text-sm font-semibold">Hay una versión nueva. Actualizá para verla.</span>
      <span className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="cursor-pointer rounded-lg bg-white/20 px-3 py-1.5 text-sm font-semibold hover:bg-white/30"
        >
          Actualizar
        </button>
        <button
          type="button"
          onClick={() => {
            dismissedRef.current = true;
            setShow(false);
          }}
          aria-label="Cerrar aviso"
          className="cursor-pointer rounded-lg px-2 py-1.5 text-sm hover:bg-white/20"
        >
          ✕
        </button>
      </span>
    </div>
  );
}
