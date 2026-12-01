import { lazy, Suspense, useEffect, useState } from 'react';
import { finanzasSupabase } from '../presentation/client';
import { FinanzasNav, type FinanzasView } from './FinanzasNav';
import { Login } from './Login';
import { TableroDireccion } from './TableroDireccion';
import { ReportarProblema } from './ReportarProblema';

const AgendaTesorería = lazy(() =>
  import('./AgendaTesorería').then((m) => ({ default: m.AgendaTesorería }))
);
const AltaObligacion = lazy(() =>
  import('./AltaObligacion').then((m) => ({ default: m.AltaObligacion }))
);
const RegistrarPago = lazy(() =>
  import('./RegistrarPago').then((m) => ({ default: m.RegistrarPago }))
);
const Cierre = lazy(() =>
  import('./Cierre').then((m) => ({ default: m.Cierre }))
);
const Fondos = lazy(() =>
  import('./Fondos').then((m) => ({ default: m.Fondos }))
);
const Inversiones = lazy(() =>
  import('./Inversiones').then((m) => ({ default: m.Inversiones }))
);
const Transferencias = lazy(() =>
  import('./Transferencias').then((m) => ({ default: m.Transferencias }))
);
const Ingresos = lazy(() =>
  import('./Ingresos').then((m) => ({ default: m.Ingresos }))
);
const Comisiones = lazy(() =>
  import('./Comisiones').then((m) => ({ default: m.Comisiones }))
);
const LibroDiario = lazy(() =>
  import('./LibroDiario').then((m) => ({ default: m.LibroDiario }))
);

const VIEW_KEYS: FinanzasView[] = [
  'tablero',
  'agenda',
  'nueva',
  'pagar',
  'ingresos',
  'transferencias',
  'comisiones',
  'cierre',
  'fondos',
  'inversiones',
  'libro',
];

// Convierte location.hash (#ingresos o #/ingresos) en una vista válida.
function viewFromHash(): FinanzasView {
  const key = window.location.hash.replace(/^#\/?/, '');
  return (VIEW_KEYS as string[]).includes(key) ? (key as FinanzasView) : 'tablero';
}

export function FinanzasShell() {
  const [view, setView] = useState<FinanzasView>(viewFromHash);
  // null = verificando sesión; boolean = autenticado o no
  const [session, setSession] = useState<boolean | null>(null);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function navigate(v: FinanzasView) {
    window.location.hash = v;
  }

  useEffect(() => {
    let cancelled = false;
    finanzasSupabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setSession(Boolean(data.session));
    });

    const { data: sub } = finanzasSupabase.auth.onAuthStateChange((_event, s) => {
      setSession(Boolean(s));
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  if (session === null) {
    return <div className="p-8 text-center text-finMuted">Cargando…</div>;
  }
  if (session === false) {
    return <Login />;
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <FinanzasNav view={view} onChange={navigate} />
      <main className="min-w-0 flex-1">
        <Suspense fallback={<div className="p-8 text-center text-finMuted">Cargando…</div>}>
          {view === 'tablero' ? (
            <TableroDireccion />
          ) : view === 'agenda' ? (
            <AgendaTesorería />
          ) : view === 'nueva' ? (
            <AltaObligacion />
          ) : view === 'pagar' ? (
            <RegistrarPago />
          ) : view === 'cierre' ? (
            <Cierre />
          ) : view === 'fondos' ? (
            <Fondos />
          ) : view === 'inversiones' ? (
            <Inversiones />
          ) : view === 'transferencias' ? (
            <Transferencias />
          ) : view === 'comisiones' ? (
            <Comisiones />
          ) : view === 'libro' ? (
            <LibroDiario />
          ) : (
            <Ingresos />
          )}
        </Suspense>
      </main>
      <ReportarProblema view={view} />
    </div>
  );
}
