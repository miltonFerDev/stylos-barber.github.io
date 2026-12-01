-- =====================================================
-- Migration 039: Finanzas — configuración inicial y reinicio de registros
-- =====================================================
-- 1. RPC reset_finanzas_data(): trunca toda la operación (misma lista que 038)
--    y devuelve el flag de configuración a "sin configurar".
--    Ejecutable SOLO por service_role (los endpoints la llaman tras validar
--    permisos con authorize('INITIALIZE_APP')). El cliente anon/authenticated
--    no puede llamarla: se revoca el execute.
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
    public.attachments,
    public.audit_events
  RESTART IDENTITY CASCADE;

  -- Vuelve a modo configuración: cierra la vigencia del flag actual.
  UPDATE public.settings_parameters
  SET valid_to = CURRENT_DATE
  WHERE key = 'app_initialized' AND valid_to IS NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_finanzas_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_finanzas_data() TO service_role;
