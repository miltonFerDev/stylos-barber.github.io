-- =====================================================
-- Migration 043: Finanzas — recaudación de estacionamiento medido
-- =====================================================
-- Recaudación por cuenta de terceros (municipalidad):
--   - Recaudación: entra la plata; 90% es pasivo "a rendir", 10% comisión (ingreso).
--   - Rendición: se paga el acumulado a la municipalidad.
-- Split 90/10 fijo. Un solo tercero por ahora (estacionamiento medido).
-- =====================================================

-- 1. Tabla de recaudaciones/rendiciones (un registro por operación)
CREATE TABLE IF NOT EXISTS public.recaudaciones (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES public.accounts(id),
  effective_date  date NOT NULL,
  amount          numeric(18,2) NOT NULL CHECK (amount > 0),
  currency        text NOT NULL,
  kind            text NOT NULL CHECK (kind IN ('RECAUDACION','RENDICION')),
  status          text NOT NULL DEFAULT 'CONFIRMADO' CHECK (status IN ('CONFIRMADO','REVERTIDO')),
  idempotency_key text NOT NULL UNIQUE,
  created_by      uuid NOT NULL REFERENCES public.users(id),
  created_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.recaudaciones ENABLE ROW LEVEL SECURITY;

CREATE POLICY finanzas_select_recaudaciones ON public.recaudaciones
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA'));

-- 2. Cuentas contables del plan (código, sin FK en journal)
INSERT INTO public.ledger_accounts (id, code, name, nature, is_postable, valid_from) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000090', '2.4', 'Recaudación a rendir',        'PASIVO',  true, '2026-12-01'),
  ('bbbbbbbb-0000-4000-8000-000000000091', '4.4', 'Comisión estacionamiento',    'INGRESO', true, '2026-12-01')
ON CONFLICT (code) DO NOTHING;

-- 3. Línea de resultado para que la comisión (10%) figure en el Resultado
INSERT INTO public.result_lines (id, code, name, nature, "order", ledger_account_id, valid_from) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000092', '4.4', 'Comisión estacionamiento', 'INGRESO', 6, '4.4', '2026-12-01')
ON CONFLICT (id) DO NOTHING;

-- 4. Reset: incluye la tabla nueva en el truncado
CREATE OR REPLACE FUNCTION public.reset_finanzas_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  TRUNCATE TABLE
    public.account_movements,
    public.daily_closings,
    public.reconciliations,
    public.journal_lines,
    public.journal_entries,
    public.commission_payment_distributions,
    public.commission_payments,
    public.commission_records,
    public.payment_applications,
    public.payments,
    public.transfers,
    public.income_distributions,
    public.income_records,
    public.external_settlements,
    public.obligations,
    public.income_forecasts,
    public.investment_evaluations,
    public.investments,
    public.reserve_fund_movements,
    public.reserve_funds,
    public.recaudaciones,
    public.attachments,
    public.audit_events
  RESTART IDENTITY CASCADE;

  UPDATE public.settings_parameters
  SET valid_to = CURRENT_DATE
  WHERE key = 'app_initialized' AND valid_to IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_finanzas_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_finanzas_data() TO service_role;
