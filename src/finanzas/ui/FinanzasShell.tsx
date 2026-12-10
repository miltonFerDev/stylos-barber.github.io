import { lazy, Suspense, useEffect, useState } from 'react';
import { finanzasSupabase, getFinanzasAccessToken } from '../presentation/client';
import { FinanzasNav, type FinanzasView } from './FinanzasNav';
import { Login } from './Login';
import { TableroDireccion } from './TableroDireccion';
import { FlujoDelDia } from './FlujoDelDia';
import { ConfiguracionInicial } from './ConfiguracionInicial';
import { ReportarProblema } from './ReportarProblema';
import { VersionBanner } from './VersionBanner';

const FINANCE_ROLES = ['DIRECCION', 'TESORERIA', 'CONTADOR', 'ADMIN_TECNICO', 'DEV'];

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
const Apartados = lazy(() =>
  import('./Apartados').then((m) => ({ default: m.Apartados }))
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
const Periodos = lazy(() =>
  import('./Periodos').then((m) => ({ default: m.Periodos }))
);
const Cuentas = lazy(() =>
  import('./Cuentas').then((m) => ({ default: m.Cuentas }))
);
const Recaudaciones = lazy(() =>
  import('./Recaudaciones').then((m) => ({ default: m.Recaudaciones }))
);
const Tarjetas = lazy(() =>
  import('./Tarjetas').then((m) => ({ default: m.Tarjetas }))
);
const Auditoria = lazy(() =>
  import('./Auditoria').then((m) => ({ default: m.Auditoria }))
);
const Resultado = lazy(() =>
  import('./Resultado').then((m) => ({ default: m.Resultado }))
);
const Arqueo = lazy(() =>
  import('../evidencia/ui/Arqueo').then((m) => ({ default: m.Arqueo }))
);
const CierreCaja = lazy(() =>
  import('../evidencia/ui/CierreCaja').then((m) => ({ default: m.CierreCaja }))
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
  'apartados',
  'inversiones',
  'libro',
  'resultado',
  'auditoria',
  'periodos',
  'cuentas',
  'recaudaciones',
  'tarjetas',
  'arqueo',
  'cierre-caja',
];

// Convierte location.hash (#ingresos o #/ingresos) en una vista válida.
function viewFromHash(): FinanzasView {
  const key = window.location.hash.replace(/^#\/?/, '');
  return (VIEW_KEYS as string[]).includes(key) ? (key as FinanzasView) : 'tablero';
}

// Pantallas con estado de borrador: se mantienen montadas al navegar para no
// perder lo que se estaba cargando. Las de solo lectura (tablero/agenda/libro)
// se remontan en cada visita para mostrar datos frescos.
const KEEP_ALIVE_VIEWS: FinanzasView[] = [
  'nueva',
  'pagar',
  'ingresos',
  'transferencias',
  'comisiones',
  'cierre',
  'fondos',
  'apartados',
  'inversiones',
  'cierre-caja',
];

function renderView(v: FinanzasView) {
  switch (v) {
    case 'tablero':
      return <TableroDireccion />;
    case 'agenda':
      return <AgendaTesorería />;
    case 'nueva':
      return <AltaObligacion />;
    case 'pagar':
      return <RegistrarPago />;
    case 'cierre':
      return <Cierre />;
    case 'fondos':
      return <Fondos />;
    case 'apartados':
      return <Apartados />;
    case 'inversiones':
      return <Inversiones />;
    case 'transferencias':
      return <Transferencias />;
    case 'comisiones':
      return <Comisiones />;
    case 'libro':
      return <LibroDiario />;
    case 'resultado':
      return <Resultado />;
    case 'auditoria':
      return <Auditoria />;
    case 'periodos':
      return <Periodos />;
    case 'cuentas':
      return <Cuentas />;
    case 'recaudaciones':
      return <Recaudaciones />;
    case 'tarjetas':
      return <Tarjetas />;
    case 'ingresos':
      return <Ingresos />;
    case 'arqueo':
      return <Arqueo />;
    case 'cierre-caja':
      return <CierreCaja />;
  }
}

export function FinanzasShell() {
  const [view, setView] = useState<FinanzasView>(viewFromHash);
  // null = verificando sesión; boolean = autenticado o no
  const [session, setSession] = useState<boolean | null>(null);
  // false mientras no esté configurada la app (saldos iniciales).
  const [initialized, setInitialized] = useState(false);
  // Vistas con borrador ya visitadas: se mantienen montadas (ocultas) al salir.
  const [keptAlive, setKeptAlive] = useState<Set<FinanzasView>>(() => new Set());
  const [roles, setRoles] = useState<string[]>([]);

  useEffect(() => {
    if (KEEP_ALIVE_VIEWS.includes(view)) {
      setKeptAlive((prev) => (prev.has(view) ? prev : new Set(prev).add(view)));
    }
  }, [view]);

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

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    getFinanzasAccessToken().then((token) => {
      if (!token || cancelled) return;
      fetch('/api/finanzas/me', { headers: { Authorization: `Bearer ${token}` } })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data) setRoles(data.roles ?? []);
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [session]);

  if (session === null) {
    return <div className="p-8 text-center text-finMuted">Cargando…</div>;
  }
  if (session === false) {
    return <Login />;
  }

  if (!initialized) {
    return <ConfiguracionInicial onDone={() => setInitialized(true)} />;
  }

  const receptionOnly = roles.length > 0 && !roles.some((r) => FINANCE_ROLES.includes(r));

  return (
    <>
      <VersionBanner />
      <div className="flex min-h-screen flex-col md:flex-row">
        <FinanzasNav view={view} onChange={navigate} receptionOnly={receptionOnly} />
      <main className="min-w-0 flex-1">
        <FlujoDelDia view={view} onNavigate={navigate} />
        {VIEW_KEYS.filter((v) => v === view || keptAlive.has(v)).map((v) => (
          <div key={v} className={v === view ? '' : 'hidden'}>
            <Suspense
              fallback={v === view ? <div className="p-8 text-center text-finMuted">Cargando…</div> : null}
            >
              {renderView(v)}
            </Suspense>
          </div>
        ))}
      </main>
      <ReportarProblema view={view} />
      </div>
    </>
  );
}
