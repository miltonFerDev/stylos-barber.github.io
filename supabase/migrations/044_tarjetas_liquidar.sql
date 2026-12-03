-- =====================================================
-- Migration 044: Finanzas — tarjetas a liquidar
-- =====================================================
-- Venta con tarjeta: la venta es ingreso hoy, pero la plata
-- entra al banco días después (plazos de TC).
--   - Venta:      Debe Tarjetas a liquidar (activo) / Haber Ingreso (4.x)
--   - Liquidación: Debe Banco (1.1.x)              / Haber Tarjetas a liquidar
-- El disponible solo sube al liquidar.
-- =====================================================

-- 1. Tabla (un registro por operación: venta o liquidación)
CREATE TABLE IF NOT EXISTS public.tarjetas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind             text NOT NULL CHECK (kind IN ('VENTA','LIQUIDACION')),
  account_id       uuid REFERENCES public.accounts(id),   -- solo LIQUIDACION (cuenta de destino)
  result_line_code text,                                   -- solo VENTA ('servicios' | 'productos')
  effective_date   date NOT NULL,
  amount           numeric(18,2) NOT NULL CHECK (amount > 0),
  currency         text NOT NULL,
  status           text NOT NULL DEFAULT 'CONFIRMADO' CHECK (status IN ('CONFIRMADO','REVERTIDO')),
  idempotency_key  text NOT NULL UNIQUE,
  created_by       uuid NOT NULL REFERENCES public.users(id),
  created_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.tarjetas ENABLE ROW LEVEL SECURITY;

CREATE POLICY finanzas_select_tarjetas ON public.tarjetas
  FOR SELECT TO authenticated USING (public.has_role('DIRECCION') OR public.has_role('TESORERIA'));

-- 2. Cuenta contable "Tarjetas a liquidar" (activo / crédito por cobrar)
INSERT INTO public.ledger_accounts (id, code, name, nature, is_postable, valid_from) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000093', '1.4', 'Tarjetas a liquidar', 'ACTIVO', true, '2026-12-01')
ON CONFLICT (code) DO NOTHING;

-- 3. Reset: incluye la tabla nueva en el truncado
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
    public.tarjetas,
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
