-- =====================================================
-- Migration 041: Finanzas — fondos de previsión / ahorro ("Apartados")
-- =====================================================
-- Fondos apéndice de una cuenta financiera (ej. "Sueldos" en Mercado Pago).
-- NO son eventos contables: no generan account_movements ni journal_entries.
-- El disponible de la cuenta se calcula como saldo teórico - Σ saldos ACTIVO.
-- =====================================================

CREATE TABLE IF NOT EXISTS public.reserve_funds (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES public.accounts(id),
  name        text NOT NULL,
  currency    text NOT NULL,
  status      text NOT NULL DEFAULT 'ACTIVO' CHECK (status IN ('ACTIVO','ANULADO')),
  created_by  uuid REFERENCES public.users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reserve_fund_movements (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fund_id              uuid NOT NULL REFERENCES public.reserve_funds(id),
  effective_date       date NOT NULL,
  amount               numeric(18,2) NOT NULL CHECK (amount > 0),
  direction            text NOT NULL CHECK (direction IN ('IN','OUT')),
  currency             text NOT NULL,
  source_document_type text NOT NULL,           -- 'manual' | 'payment'
  source_document_id   text,                    -- null manual; = payment.id al pagar
  idempotency_key      text NOT NULL UNIQUE,
  created_by           uuid REFERENCES public.users(id),
  created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reserve_funds_account ON public.reserve_funds (account_id);
CREATE INDEX IF NOT EXISTS idx_reserve_fund_movements_fund ON public.reserve_fund_movements (fund_id);

ALTER TABLE public.reserve_funds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reserve_fund_movements ENABLE ROW LEVEL SECURITY;

-- Lectura operativa: DIRECCION + TESORERIA (mismo patrón que accounts).
-- Escrituras: solo service_role (las mutaciones van por el cliente server).
CREATE POLICY finanzas_select_reserve_funds ON public.reserve_funds
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA'));

CREATE POLICY finanzas_select_reserve_fund_movements ON public.reserve_fund_movements
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA'));

-- =====================================================
-- Reset: actualiza reset_finanzas_data() para truncar las tablas nuevas.
-- 039 ya está aplicada; se recrea la función para que el reinicio no deje
-- fondos huérfanos.
-- =====================================================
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
