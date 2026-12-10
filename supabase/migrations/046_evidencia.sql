-- =====================================================
-- Migration 046: Evidencia — arqueo y cierre de caja (pre-contable)
-- =====================================================
-- Capa de registro previo a la contable. NO genera asientos ni toca el libro.
--   - Reutiliza `persons` (role=BARBERO) como catálogo de integrantes.
--   - Reutiliza `audit_events` (append-only) para la trazabilidad, con una
--     columna `details` (jsonb) para el snapshot valor anterior/nuevo.
--   - Lectura para DIRECCION/TESORERIA/RECEPCION; mutaciones vía service_role.
-- Moneda única ARS (importes numeric, sin columna currency).
-- =====================================================

-- 0a. Limpieza de versiones previas de esta migración (autónoma -> reutiliza persons/audit_events)
DROP TABLE IF EXISTS public.evidencia_historial CASCADE;
DROP TABLE IF EXISTS public.evidencia_movimientos CASCADE;
DROP TABLE IF EXISTS public.evidencia_cierre_integrantes CASCADE;
DROP TABLE IF EXISTS public.evidencia_arqueos CASCADE;
DROP TABLE IF EXISTS public.evidencia_cierres CASCADE;
DROP TABLE IF EXISTS public.evidencia_integrantes CASCADE;
DROP FUNCTION IF EXISTS public.prevent_evidencia_historial_mutation();

-- 0b. Columna de snapshot en el audit compartido (nullable, aditiva)
ALTER TABLE public.audit_events ADD COLUMN IF NOT EXISTS details jsonb;

-- 1. Arqueos (conteo puntual + traspaso de custodia)
CREATE TABLE IF NOT EXISTS public.evidencia_arqueos (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada                date NOT NULL,
  servicios              integer NOT NULL DEFAULT 0 CHECK (servicios >= 0),
  productos              integer NOT NULL DEFAULT 0 CHECK (productos >= 0),
  efectivo               numeric(18,2) NOT NULL DEFAULT 0,
  billetera              numeric(18,2) NOT NULL DEFAULT 0,
  tarjetas               numeric(18,2) NOT NULL DEFAULT 0,
  entrega_integrante_id  uuid NOT NULL REFERENCES public.persons(id),
  recibe_integrante_id   uuid NOT NULL REFERENCES public.persons(id),
  status                 text NOT NULL DEFAULT 'CONFIRMADO' CHECK (status IN ('CONFIRMADO')),
  version                integer NOT NULL DEFAULT 1,
  idempotency_key        text NOT NULL UNIQUE,
  created_by             uuid NOT NULL REFERENCES public.users(id),
  created_at             timestamptz NOT NULL DEFAULT now()
);

-- 2. Cierres (un solo cierre por jornada; ante error se corrige)
CREATE TABLE IF NOT EXISTS public.evidencia_cierres (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  jornada         date NOT NULL UNIQUE,
  servicios       integer NOT NULL DEFAULT 0 CHECK (servicios >= 0),
  productos       integer NOT NULL DEFAULT 0 CHECK (productos >= 0),
  status          text NOT NULL DEFAULT 'BORRADOR' CHECK (status IN ('BORRADOR','CONFIRMADO')),
  version         integer NOT NULL DEFAULT 0,
  idempotency_key text NOT NULL,
  created_by      uuid NOT NULL REFERENCES public.users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  confirmed_at    timestamptz
);

-- 3. Registro por integrante dentro del cierre (base/comision/propina + pago)
CREATE TABLE IF NOT EXISTS public.evidencia_cierre_integrantes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cierre_id      uuid NOT NULL REFERENCES public.evidencia_cierres(id) ON DELETE CASCADE,
  integrante_id  uuid NOT NULL REFERENCES public.persons(id),
  base           numeric(18,2) NOT NULL DEFAULT 0,
  comision       numeric(18,2) NOT NULL DEFAULT 0,
  propina        numeric(18,2) NOT NULL DEFAULT 0,
  coincide       boolean,
  motivo         text,
  efectivo       numeric(18,2) NOT NULL DEFAULT 0,
  transferencia  numeric(18,2) NOT NULL DEFAULT 0
);

-- 4. Movimientos adicionales (ingresos / egresos de la jornada)
CREATE TABLE IF NOT EXISTS public.evidencia_movimientos (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cierre_id uuid NOT NULL REFERENCES public.evidencia_cierres(id) ON DELETE CASCADE,
  tipo      text NOT NULL CHECK (tipo IN ('INGRESO','EGRESO')),
  monto     numeric(18,2) NOT NULL CHECK (monto > 0),
  concepto  text NOT NULL
);

-- =====================================================
-- RLS: lectura para roles de evidencia; mutaciones por service_role
-- =====================================================
ALTER TABLE public.evidencia_arqueos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidencia_cierres ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidencia_cierre_integrantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evidencia_movimientos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS evidencia_select_arqueos ON public.evidencia_arqueos;
DROP POLICY IF EXISTS evidencia_select_cierres ON public.evidencia_cierres;
DROP POLICY IF EXISTS evidencia_select_cierre_integrantes ON public.evidencia_cierre_integrantes;
DROP POLICY IF EXISTS evidencia_select_movimientos ON public.evidencia_movimientos;

CREATE POLICY evidencia_select_arqueos ON public.evidencia_arqueos
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA') OR public.has_role('RECEPCION'));

CREATE POLICY evidencia_select_cierres ON public.evidencia_cierres
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA') OR public.has_role('RECEPCION'));

CREATE POLICY evidencia_select_cierre_integrantes ON public.evidencia_cierre_integrantes
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA') OR public.has_role('RECEPCION'));

CREATE POLICY evidencia_select_movimientos ON public.evidencia_movimientos
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA') OR public.has_role('RECEPCION'));

-- =====================================================
-- Seed: rol RECEPCION (RBAC). Los integrantes salen de `persons` (role=BARBERO).
-- =====================================================
INSERT INTO public.roles (id, code, name) VALUES
  ('11111111-0000-4000-8000-000000000006', 'RECEPCION', 'Recepción')
ON CONFLICT (code) DO NOTHING;
