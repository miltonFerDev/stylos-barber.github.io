-- =====================================================
-- Migration 040: Finanzas — abre el período contable 2026-12
-- =====================================================
-- Se suma diciembre para poder registrar operaciones del mes.
-- Idempotente: UUID fijo + ON CONFLICT (code) DO NOTHING.
-- =====================================================

INSERT INTO public.accounting_periods (id, code, starts_on, ends_on, status)
VALUES
  ('bbbbbbbb-0000-4000-8000-000000000003', '2026-12', '2026-12-01', '2026-12-31', 'ABIERTO')
ON CONFLICT (code) DO NOTHING;
