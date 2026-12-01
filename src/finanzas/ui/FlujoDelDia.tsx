import type { FinanzasView } from './FinanzasNav';

const PASOS: { view: FinanzasView; label: string }[] = [
  { view: 'ingresos', label: 'Ingresos' },
  { view: 'comisiones', label: 'Comisiones' },
  { view: 'pagar', label: 'Pagar' },
  { view: 'cierre', label: 'Cierre' },
];

/**
 * Stepper del cierre diario. Solo navega (no valida ni marca "hecho"):
 * el avance es manual porque la app es informativa, no impone orden.
 */
export function FlujoDelDia({
  view,
  onNavigate,
}: {
  view: FinanzasView;
  onNavigate: (v: FinanzasView) => void;
}) {
  const idx = PASOS.findIndex((p) => p.view === view);
  if (idx === -1) return null;

  const siguiente = PASOS[idx + 1];

  return (
    <div className="border-b border-finBorder bg-finSurface px-4 py-3">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-2">
        <span className="text-sm font-semibold uppercase tracking-wide text-finMuted">
          Cerrar el día · {idx + 1}/{PASOS.length}
        </span>
        <ol className="flex flex-wrap items-center gap-1">
          {PASOS.map((p, i) => (
            <li key={p.view} aria-current={i === idx ? 'step' : undefined}>
              <button
                type="button"
                onClick={() => onNavigate(p.view)}
                className={`min-h-10 rounded-full px-3 text-sm font-semibold transition-colors cursor-pointer ${
                  i === idx
                    ? 'bg-finAccent text-white'
                    : 'text-finMuted hover:bg-finBorder/60 hover:text-finText'
                }`}
              >
                {i + 1}. {p.label}
              </button>
            </li>
          ))}
        </ol>
        {siguiente && (
          <button
            type="button"
            onClick={() => onNavigate(siguiente.view)}
            className="ml-auto min-h-10 rounded-lg bg-finAccent px-4 text-sm font-semibold text-white transition-colors hover:bg-finAccentHover"
          >
            Siguiente: {siguiente.label} →
          </button>
        )}
      </div>
    </div>
  );
}
