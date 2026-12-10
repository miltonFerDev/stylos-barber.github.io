import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../../presentation/client';
import { Historial } from './Historial';

type Integrante = { id: string; displayName: string };
type Money = { amount: string; currency: string };
type Categorias = { servicios: boolean; productos: boolean };

type IntegranteRegistro = {
  categorias: Categorias;
  base: string;
  comision: string;
  propina: string;
  coincide: boolean | null;
  motivo: string;
  efectivo: string;
  transferencia: string;
};

type Movimiento = { monto: string; concepto: string };

type DetalleIntegrante = {
  integranteId: string;
  categorias: Categorias;
  base: Money;
  comision: Money;
  propina: Money;
  coincide: boolean | null;
  motivo: string | null;
  efectivo: Money;
  transferencia: Money;
};

type DetalleMovimiento = { tipo: 'INGRESO' | 'EGRESO'; monto: Money; concepto: string };

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(amount: string): string {
  const n = Number(amount) || 0;
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 }).format(n);
}

function field(label: string, children: React.ReactNode) {
  return (
    <div>
      <label className="mb-1 block text-base font-medium text-finText">{label}</label>
      {children}
    </div>
  );
}

function emptyRegistro(categorias: Categorias): IntegranteRegistro {
  return {
    categorias,
    base: '',
    comision: '',
    propina: '',
    coincide: null,
    motivo: '',
    efectivo: '',
    transferencia: '',
  };
}

const PASOS = ['Fecha y personal', 'Registro', 'Pago', 'Ingresos', 'Egresos', 'Resumen'];

export function CierreCaja() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [integrantes, setIntegrantes] = useState<Integrante[]>([]);

  const [step, setStep] = useState(1);
  const [jornada, setJornada] = useState(today());
  const [categorias, setCategorias] = useState<Categorias>({ servicios: true, productos: false });
  const [selected, setSelected] = useState<string[]>([]);
  const [registros, setRegistros] = useState<Record<string, IntegranteRegistro>>({});
  const [ingresos, setIngresos] = useState<Movimiento[]>([]);
  const [egresos, setEgresos] = useState<Movimiento[]>([]);

  const [cierreId, setCierreId] = useState<string | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [detalle, setDetalle] = useState<{ integrantes: DetalleIntegrante[]; movimientos: DetalleMovimiento[] } | null>(null);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [verHistorial, setVerHistorial] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const [intRes, cieRes] = await Promise.all([
      fetch('/api/evidencia/integrantes', { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`/api/evidencia/cierres?jornada=${encodeURIComponent(jornada)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);
    if (!intRes.ok || !cieRes.ok) {
      setStatus('error');
      return;
    }
    const intData = await intRes.json();
    const cieData = await cieRes.json();
    setIntegrantes(intData.integrantes ?? []);

    if (cieData.cierre && cieData.cierre.status === 'CONFIRMADO') {
      setConfirmado(true);
      setCierreId(cieData.cierre.id);
      setDetalle({ integrantes: cieData.integrantes ?? [], movimientos: cieData.movimientos ?? [] });
    } else {
      setConfirmado(false);
      setCierreId(null);
      setDetalle(null);
      if (cieData.cierre) {
        setCategorias(cieData.cierre.categorias ?? { servicios: true, productos: false });
      }
    }
    setStatus('ready');
  }, [jornada]);

  useEffect(() => {
    load().catch(() => setStatus('error'));
  }, [load]);

  function toggleSelected(id: string) {
    setSelected((prev) => {
      if (prev.includes(id)) {
        setRegistros((r) => {
          const next = { ...r };
          delete next[id];
          return next;
        });
        return prev.filter((x) => x !== id);
      }
      setRegistros((r) => ({ ...r, [id]: emptyRegistro(categorias) }));
      return [...prev, id];
    });
  }

  function updateRegistro(id: string, patch: Partial<IntegranteRegistro>) {
    setRegistros((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  }

  const liquidar = (r: IntegranteRegistro) => (Number(r.base) || 0) + (Number(r.comision) || 0) + (Number(r.propina) || 0);
  const pagado = (r: IntegranteRegistro) => (Number(r.efectivo) || 0) + (Number(r.transferencia) || 0);

  function command() {
    return {
      jornada,
      categorias,
      integrantes: selected.map((id) => {
        const r = registros[id];
        return {
          integranteId: id,
          categorias: r.categorias,
          base: r.base || '0',
          comision: r.comision || '0',
          propina: r.propina || '0',
          coincide: r.coincide,
          motivo: r.motivo.trim() || null,
          efectivo: r.efectivo || '0',
          transferencia: r.transferencia || '0',
        };
      }),
      movimientos: [
        ...ingresos.map((m) => ({ tipo: 'INGRESO', monto: m.monto || '0', concepto: m.concepto })),
        ...egresos.map((m) => ({ tipo: 'EGRESO', monto: m.monto || '0', concepto: m.concepto })),
      ],
    };
  }

  async function guardarBorrador() {
    const token = await getFinanzasAccessToken();
    if (!token) return;
    await fetch('/api/evidencia/cierres', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(command()),
    }).catch(() => null);
  }

  function siguiente() {
    if (step < 6) {
      if (!corrigiendo) guardarBorrador();
      setStep((s) => s + 1);
    }
  }

  function startCorregir() {
    if (!detalle) return;
    const sel = detalle.integrantes.map((i) => i.integranteId);
    const regs: Record<string, IntegranteRegistro> = {};
    for (const i of detalle.integrantes) {
      regs[i.integranteId] = {
        categorias: i.categorias,
        base: i.base.amount,
        comision: i.comision.amount,
        propina: i.propina.amount,
        coincide: i.coincide,
        motivo: i.motivo ?? '',
        efectivo: i.efectivo.amount,
        transferencia: i.transferencia.amount,
      };
    }
    setCategorias(detalle.integrantes.length > 0 ? detalle.integrantes[0].categorias : { servicios: true, productos: false });
    setSelected(sel);
    setRegistros(regs);
    setIngresos(detalle.movimientos.filter((m) => m.tipo === 'INGRESO').map((m) => ({ monto: m.monto.amount, concepto: m.concepto })));
    setEgresos(detalle.movimientos.filter((m) => m.tipo === 'EGRESO').map((m) => ({ monto: m.monto.amount, concepto: m.concepto })));
    setMotivo('');
    setCorrigiendo(true);
    setVerHistorial(false);
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function onSubmit() {
    setError(null);
    setSuccess(false);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const url = corrigiendo ? `/api/evidencia/cierres/${cierreId}` : '/api/evidencia/cierres/confirmar';
    const method = corrigiendo ? 'PUT' : 'POST';
    const body: Record<string, unknown> = command();
    if (corrigiendo) body.motivo = motivo.trim();

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    setSubmitting(false);
    if (res.ok) {
      setSuccess(true);
      setCorrigiendo(false);
      load().catch(() => setStatus('error'));
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo confirmar el cierre.');
    }
  }

  const nameById = new Map(integrantes.map((i) => [i.id, i.displayName]));

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando cierre…</div>;
  }
  if (status === 'error') {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la pantalla de cierre.</div>;
  }

  if (confirmado && !corrigiendo) {
    const nIngresos = detalle?.movimientos.filter((m) => m.tipo === 'INGRESO').length ?? 0;
    const nEgresos = detalle?.movimientos.filter((m) => m.tipo === 'EGRESO').length ?? 0;
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <header className="mb-6">
          <h1 className="text-2xl font-bold text-finText">Cierre de caja</h1>
          <p className="mt-1 text-base text-finMuted">Jornada {jornada}</p>
        </header>

        <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">Cierre confirmado.</p>

        <ul className="space-y-2">
          {detalle?.integrantes.map((i) => {
            const liquidar = Number(i.base.amount) + Number(i.comision.amount) + Number(i.propina.amount);
            return (
              <li key={i.integranteId} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
                <p className="font-medium text-finText">{nameById.get(i.integranteId) ?? i.integranteId}</p>
                <p className="text-sm text-finMuted">
                  Base {formatMoney(i.base.amount)} · Comisión {formatMoney(i.comision.amount)} · Propina {formatMoney(i.propina.amount)}
                </p>
                <p className="text-sm text-finMuted">A liquidar {formatMoney(String(liquidar))}</p>
              </li>
            );
          })}
          <li className="rounded-xl border border-finBorder bg-finSurface px-4 py-3 text-sm text-finMuted">
            Ingresos adicionales: {nIngresos} · Egresos: {nEgresos}
          </li>
        </ul>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={startCorregir}
            className="min-h-12 flex-1 rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover"
          >
            Corregir
          </button>
          <button
            type="button"
            onClick={() => setVerHistorial((v) => !v)}
            className="min-h-12 rounded-lg border border-finBorder px-4 py-3 text-base font-semibold text-finMuted hover:text-finText"
          >
            Historial
          </button>
        </div>

        {verHistorial && cierreId && (
          <div className="mt-4">
            <Historial registroId={cierreId} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Cierre de caja</h1>
        <p className="mt-1 text-base text-finMuted">
          Paso {step} de 6 · {PASOS[step - 1]}
          {corrigiendo && <span className="ml-2 text-finAccent">(corrección)</span>}
        </p>
      </header>

      {success && (
        <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">
          {corrigiendo ? 'Cierre corregido.' : 'Cierre confirmado.'}
        </p>
      )}

      {step === 1 && (
        <div className="space-y-4">
          {field('Fecha', <input className={inputClass} type="date" value={jornada} onChange={(e) => setJornada(e.target.value)} />)}
          <div>
            <p className="mb-1 text-base font-medium text-finText">Categorías</p>
            <label className="flex items-center gap-2 py-1 text-base text-finText">
              <input type="checkbox" checked={categorias.servicios} onChange={(e) => setCategorias((c) => ({ ...c, servicios: e.target.checked }))} />
              Servicios
            </label>
            <label className="flex items-center gap-2 py-1 text-base text-finText">
              <input type="checkbox" checked={categorias.productos} onChange={(e) => setCategorias((c) => ({ ...c, productos: e.target.checked }))} />
              Productos
            </label>
          </div>
          <div>
            <p className="mb-1 text-base font-medium text-finText">Personal activo</p>
            {integrantes.map((i) => (
              <label key={i.id} className="flex items-center gap-2 py-1 text-base text-finText">
                <input type="checkbox" checked={selected.includes(i.id)} onChange={() => toggleSelected(i.id)} />
                {i.displayName}
              </label>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          {selected.map((id) => {
            const r = registros[id];
            const pct = (Number(r.comision) || 0) > 0 && (Number(r.base) || 0) > 0 ? ((Number(r.comision) / Number(r.base)) * 100).toFixed(1) : '—';
            return (
              <section key={id} className="rounded-xl border border-finBorder bg-finSurface p-4">
                <h2 className="mb-3 text-lg font-semibold text-finText">{nameById.get(id) ?? id}</h2>
                <div className="space-y-3">
                  {field('Base', <input className={inputClass} type="number" min="0" step="0.01" value={r.base} onChange={(e) => updateRegistro(id, { base: e.target.value })} />)}
                  {field('Comisión', <input className={inputClass} type="number" min="0" step="0.01" value={r.comision} onChange={(e) => updateRegistro(id, { comision: e.target.value })} />)}
                  {field('Propina', <input className={inputClass} type="number" min="0" step="0.01" value={r.propina} onChange={(e) => updateRegistro(id, { propina: e.target.value })} />)}
                  <p className="text-sm text-finMuted">% observado: {pct}%</p>
                  <div>
                    <p className="mb-1 text-base font-medium text-finText">¿Coincide con el sistema de referencia?</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => updateRegistro(id, { coincide: true })} className={`min-h-12 flex-1 rounded-lg border px-3 text-base font-semibold ${r.coincide === true ? 'border-finAccent bg-finAccent/10 text-finAccent' : 'border-finBorder text-finText'}`}>Sí</button>
                      <button type="button" onClick={() => updateRegistro(id, { coincide: false })} className={`min-h-12 flex-1 rounded-lg border px-3 text-base font-semibold ${r.coincide === false ? 'border-finAccent bg-finAccent/10 text-finAccent' : 'border-finBorder text-finText'}`}>No</button>
                    </div>
                  </div>
                  {r.coincide === false && field('Motivo', <input className={inputClass} value={r.motivo} onChange={(e) => updateRegistro(id, { motivo: e.target.value })} placeholder="¿Por qué no coincide?" />)}
                </div>
              </section>
            );
          })}
          {selected.length === 0 && <p className="text-finMuted">Seleccioná el personal activo en el paso 1.</p>}
        </div>
      )}

      {step === 3 && (
        <div className="space-y-6">
          {selected.map((id) => {
            const r = registros[id];
            const diff = liquidar(r) - pagado(r);
            return (
              <section key={id} className="rounded-xl border border-finBorder bg-finSurface p-4">
                <h2 className="mb-3 text-lg font-semibold text-finText">{nameById.get(id) ?? id}</h2>
                <p className="mb-3 text-base text-finText">Importe a liquidar: <strong>{formatMoney(String(liquidar(r)))}</strong></p>
                <div className="space-y-3">
                  {field('Efectivo', <input className={inputClass} type="number" min="0" step="0.01" value={r.efectivo} onChange={(e) => updateRegistro(id, { efectivo: e.target.value })} />)}
                  {field('Transferencia', <input className={inputClass} type="number" min="0" step="0.01" value={r.transferencia} onChange={(e) => updateRegistro(id, { transferencia: e.target.value })} />)}
                  <p className={`text-sm font-semibold ${diff === 0 ? 'text-finPositive' : 'text-finDanger'}`}>
                    {diff === 0 ? 'Cuadra' : `Diferencia: ${formatMoney(String(diff))}`}
                  </p>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {step === 4 && <MovimientosEditor titulo="Ingresos" items={ingresos} onChange={setIngresos} />}
      {step === 5 && <MovimientosEditor titulo="Egresos" items={egresos} onChange={setEgresos} />}

      {step === 6 && (
        <div className="space-y-4">
          <p className="text-base text-finText">Fecha: <strong>{jornada}</strong></p>
          <p className="text-base text-finText">Categorías: {categorias.servicios ? 'Servicios' : ''}{categorias.servicios && categorias.productos ? ' · ' : ''}{categorias.productos ? 'Productos' : ''}</p>
          <div className="space-y-2">
            {selected.map((id) => {
              const r = registros[id];
              const diff = liquidar(r) - pagado(r);
              return (
                <div key={id} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
                  <p className="font-medium text-finText">{nameById.get(id) ?? id}</p>
                  <p className="text-sm text-finMuted">
                    Base {formatMoney(r.base || '0')} · Comisión {formatMoney(r.comision || '0')} · Propina {formatMoney(r.propina || '0')}
                  </p>
                  <p className="text-sm text-finMuted">
                    A liquidar {formatMoney(String(liquidar(r)))} · Efectivo {formatMoney(r.efectivo || '0')} · Transferencia {formatMoney(r.transferencia || '0')}
                  </p>
                  {diff !== 0 && <p className="text-sm font-semibold text-finDanger">Diferencia {formatMoney(String(diff))}</p>}
                </div>
              );
            })}
          </div>
          <p className="text-base text-finText">Ingresos adicionales: {ingresos.length}</p>
          <p className="text-base text-finText">Egresos: {egresos.length}</p>

          {corrigiendo && field('Motivo de la corrección', <input className={inputClass} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="¿Por qué corregís?" required />)}

          {error && <p role="alert" className="rounded-lg bg-finDanger/10 px-3 py-2 text-base text-finDanger">{error}</p>}

          <button
            type="button"
            onClick={onSubmit}
            disabled={submitting || (corrigiendo && !motivo.trim())}
            className="min-h-12 w-full rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
          >
            {submitting ? 'Guardando…' : corrigiendo ? 'Guardar corrección' : 'Confirmar'}
          </button>
        </div>
      )}

      {step < 6 && (
        <div className="mt-6 flex gap-2">
          {step > 1 && (
            <button type="button" onClick={() => setStep((s) => s - 1)} className="min-h-12 flex-1 rounded-lg border border-finBorder px-4 py-3 text-base font-semibold text-finMuted hover:text-finText">
              Atrás
            </button>
          )}
          <button type="button" onClick={siguiente} className="min-h-12 flex-1 rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover">
            Siguiente
          </button>
        </div>
      )}
    </div>
  );
}

function MovimientosEditor({
  titulo,
  items,
  onChange,
}: {
  titulo: string;
  items: Movimiento[];
  onChange: (items: Movimiento[]) => void;
}) {
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold text-finText">{titulo}</h2>
      {items.map((m, idx) => (
        <div key={idx} className="space-y-2 rounded-xl border border-finBorder bg-finSurface p-3">
          {field('Monto', <input className={inputClass} type="number" min="0" step="0.01" value={m.monto} onChange={(e) => onChange(items.map((x, i) => (i === idx ? { ...x, monto: e.target.value } : x)))} />)}
          {field('Concepto', <input className={inputClass} value={m.concepto} onChange={(e) => onChange(items.map((x, i) => (i === idx ? { ...x, concepto: e.target.value } : x)))} />)}
          <button type="button" onClick={() => onChange(items.filter((_, i) => i !== idx))} className="min-h-12 rounded-lg border border-finBorder px-3 text-base font-semibold text-finDanger">
            Eliminar
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { monto: '', concepto: '' }])} className="min-h-12 w-full rounded-lg border border-finBorder px-4 py-3 text-base font-semibold text-finAccent">
        + Agregar
      </button>
    </div>
  );
}
