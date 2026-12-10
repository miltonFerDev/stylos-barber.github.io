import { useCallback, useEffect, useState } from 'react';
import { getFinanzasAccessToken } from '../../presentation/client';
import { Historial } from './Historial';

type Integrante = { id: string; displayName: string };
type Money = { amount: string; currency: string };
type Arqueo = {
  id: string;
  jornada: string;
  servicios: number;
  productos: number;
  efectivo: Money;
  billetera: Money;
  tarjetas: Money;
  entregaIntegranteId: string;
  recibeIntegranteId: string;
  version: number;
  createdAt: string;
};

const inputClass =
  'w-full rounded-lg border border-finBorder bg-finSurface px-4 py-3 text-base text-finText placeholder:text-finMuted focus:border-finAccent focus:outline-none';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatMoney(m: Money): string {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: m.currency,
    minimumFractionDigits: 2,
  }).format(Number(m.amount));
}

function field(label: string, children: React.ReactNode) {
  return (
    <div>
      <label className="mb-1 block text-base font-medium text-finText">{label}</label>
      {children}
    </div>
  );
}

export function Arqueo() {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [integrantes, setIntegrantes] = useState<Integrante[]>([]);
  const [arqueos, setArqueos] = useState<Arqueo[]>([]);

  const [jornada, setJornada] = useState(today());
  const [servicios, setServicios] = useState('0');
  const [productos, setProductos] = useState('0');
  const [efectivo, setEfectivo] = useState('0');
  const [billetera, setBilletera] = useState('0');
  const [tarjetas, setTarjetas] = useState('0');
  const [entrega, setEntrega] = useState('');
  const [recibe, setRecibe] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [corrigiendo, setCorrigiendo] = useState<Arqueo | null>(null);
  const [motivo, setMotivo] = useState('');
  const [historialFor, setHistorialFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    const token = await getFinanzasAccessToken();
    if (!token) {
      setStatus('error');
      return;
    }
    const [intRes, arqRes] = await Promise.all([
      fetch('/api/evidencia/integrantes', { headers: { Authorization: `Bearer ${token}` } }),
      fetch(`/api/evidencia/arqueos?jornada=${encodeURIComponent(jornada)}`, {
        headers: { Authorization: `Bearer ${token}` },
      }),
    ]);
    if (!intRes.ok || !arqRes.ok) {
      setStatus('error');
      return;
    }
    const intData = await intRes.json();
    const arqData = await arqRes.json();
    setIntegrantes(intData.integrantes ?? []);
    setArqueos(arqData.arqueos ?? []);
    setStatus('ready');
  }, [jornada]);

  useEffect(() => {
    load().catch(() => setStatus('error'));
  }, [load]);

  function startCorregir(a: Arqueo) {
    setCorrigiendo(a);
    setJornada(a.jornada);
    setServicios(String(a.servicios));
    setProductos(String(a.productos));
    setEfectivo(a.efectivo.amount);
    setBilletera(a.billetera.amount);
    setTarjetas(a.tarjetas.amount);
    setEntrega(a.entregaIntegranteId);
    setRecibe(a.recibeIntegranteId);
    setMotivo('');
    setError(null);
    setSuccess(false);
    setHistorialFor(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelCorregir() {
    setCorrigiendo(null);
    setMotivo('');
    setServicios('0');
    setProductos('0');
    setEfectivo('0');
    setBilletera('0');
    setTarjetas('0');
    setEntrega('');
    setRecibe('');
    setError(null);
  }

  async function onConfirmar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(false);
    setSubmitting(true);
    const token = await getFinanzasAccessToken();
    const url = corrigiendo ? `/api/evidencia/arqueos/${corrigiendo.id}` : '/api/evidencia/arqueos';
    const method = corrigiendo ? 'PUT' : 'POST';
    const body: Record<string, unknown> = {
      jornada,
      servicios: Number(servicios),
      productos: Number(productos),
      efectivo,
      billetera,
      tarjetas,
      entregaIntegranteId: entrega,
      recibeIntegranteId: recibe,
    };
    if (corrigiendo) body.motivo = motivo.trim();

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    setSubmitting(false);
    if (res.ok) {
      setSuccess(true);
      cancelCorregir();
      load().catch(() => setStatus('error'));
    } else {
      const err = await res.json().catch(() => null);
      setError(err?.message || 'No se pudo guardar el arqueo.');
    }
  }

  const nameById = new Map(integrantes.map((i) => [i.id, i.displayName]));

  if (status === 'loading') {
    return <div className="p-8 text-center text-finMuted">Cargando arqueo…</div>;
  }
  if (status === 'error') {
    return <div className="p-8 text-center text-finDanger">No se pudo cargar la pantalla de arqueo.</div>;
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-finText">Arqueo de caja</h1>
        <p className="mt-1 text-base text-finMuted">
          Registrá el conteo de cantidades e importes ·{' '}
          <a href="/finanzas/ayuda" className="text-finAccent underline">
            Ver ayuda
          </a>
        </p>
      </header>

      {success && (
        <p className="mb-4 rounded-lg bg-finPositive/10 px-4 py-3 text-base text-finPositive">
          {corrigiendo ? 'Arqueo corregido.' : 'Arqueo confirmado.'}
        </p>
      )}

      {corrigiendo && (
        <p className="mb-3 rounded-lg bg-finAccent/10 px-3 py-2 text-base text-finAccent">
          Corrigiendo arqueo N.º {corrigiendo.id.slice(0, 8)} (v{corrigiendo.version})
        </p>
      )}

      <form onSubmit={onConfirmar} className="space-y-4">
        {field(
          'Fecha',
          <input className={inputClass} type="date" value={jornada} onChange={(e) => setJornada(e.target.value)} required />
        )}

        <p className="pt-1 text-sm font-semibold uppercase tracking-widest text-finMuted">Conteo</p>
        {field(
          'Servicios (cantidad)',
          <input className={inputClass} type="number" min="0" step="1" value={servicios} onChange={(e) => setServicios(e.target.value)} required />
        )}
        {field(
          'Productos (cantidad)',
          <input className={inputClass} type="number" min="0" step="1" value={productos} onChange={(e) => setProductos(e.target.value)} required />
        )}
        {field(
          'Efectivo',
          <input className={inputClass} type="number" min="0" step="0.01" value={efectivo} onChange={(e) => setEfectivo(e.target.value)} required />
        )}
        {field(
          'Billetera digital',
          <input className={inputClass} type="number" min="0" step="0.01" value={billetera} onChange={(e) => setBilletera(e.target.value)} required />
        )}
        {field(
          'Tarjetas',
          <input className={inputClass} type="number" min="0" step="0.01" value={tarjetas} onChange={(e) => setTarjetas(e.target.value)} required />
        )}

        {field(
          'Entrega',
          <select className={inputClass} value={entrega} onChange={(e) => setEntrega(e.target.value)} required>
            <option value="">Elegí…</option>
            {integrantes.map((i) => (
              <option key={i.id} value={i.id}>
                {i.displayName}
              </option>
            ))}
          </select>
        )}
        {field(
          'Recibe',
          <select className={inputClass} value={recibe} onChange={(e) => setRecibe(e.target.value)} required>
            <option value="">Elegí…</option>
            {integrantes.map((i) => (
              <option key={i.id} value={i.id}>
                {i.displayName}
              </option>
            ))}
          </select>
        )}

        {corrigiendo &&
          field('Motivo de la corrección', (
            <input className={inputClass} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="¿Por qué corregís?" required />
          ))}

        {error && (
          <p role="alert" className="rounded-lg bg-finDanger/10 px-3 py-2 text-base text-finDanger">
            {error}
          </p>
        )}

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={submitting || !entrega || !recibe || (corrigiendo !== null && !motivo.trim())}
            className="min-h-12 flex-1 rounded-lg bg-finAccent px-4 py-3 text-base font-semibold text-white transition-colors hover:bg-finAccentHover disabled:opacity-50"
          >
            {submitting ? 'Guardando…' : corrigiendo ? 'Guardar corrección' : 'Confirmar'}
          </button>
          {corrigiendo && (
            <button
              type="button"
              onClick={cancelCorregir}
              className="min-h-12 rounded-lg border border-finBorder px-4 py-3 text-base font-semibold text-finMuted hover:text-finText"
            >
              Cancelar
            </button>
          )}
        </div>
      </form>

      <section className="mt-10">
        <h2 className="mb-3 text-lg font-semibold text-finText">Arqueos de la jornada ({arqueos.length})</h2>
        {arqueos.length === 0 ? (
          <p className="text-finMuted">Sin arqueos para esta fecha.</p>
        ) : (
          <ul className="space-y-2">
            {arqueos.map((a) => (
              <li key={a.id} className="rounded-xl border border-finBorder bg-finSurface px-4 py-3">
                <p className="text-base font-medium text-finText">Arqueo N.º {a.id.slice(0, 8)} (v{a.version})</p>
                <p className="text-sm text-finMuted">
                  {a.servicios} servicios · {a.productos} productos · efectivo {formatMoney(a.efectivo)} · billetera{' '}
                  {formatMoney(a.billetera)} · tarjetas {formatMoney(a.tarjetas)}
                </p>
                <p className="text-sm text-finMuted">
                  Entrega: {nameById.get(a.entregaIntegranteId) ?? '—'} · Recibe:{' '}
                  {nameById.get(a.recibeIntegranteId) ?? '—'}
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => startCorregir(a)}
                    className="min-h-12 rounded-lg border border-finBorder px-3 text-base font-semibold text-finAccent hover:bg-finBorder/60"
                  >
                    Corregir
                  </button>
                  <button
                    type="button"
                    onClick={() => setHistorialFor(historialFor === a.id ? null : a.id)}
                    className="min-h-12 rounded-lg border border-finBorder px-3 text-base font-semibold text-finMuted hover:text-finText"
                  >
                    Historial
                  </button>
                </div>
                {historialFor === a.id && (
                  <div className="mt-3 border-t border-finBorder pt-3">
                    <Historial registroId={a.id} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
