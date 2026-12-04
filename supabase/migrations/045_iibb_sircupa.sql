-- =====================================================
-- Migration 045: Finanzas — IIBB a cuenta (retención SIRCUPA)
-- =====================================================
-- Mercado Pago retiene 2,5% de Ingresos Brutos (régimen SIRCUPA)
-- en cada acreditación. La retención es un activo (crédito fiscal),
-- no un gasto: se compensa con el IIBB a pagar.
--   - Venta MP $100: Debe MP 97,50 / Debe IIBB a cuenta 2,50 / Haber Ingreso 100.
-- El disponible de MP sube solo el neto (97,50).
-- =====================================================

-- Cuenta contable del activo (crédito fiscal por retenciones de IIBB)
INSERT INTO public.ledger_accounts (id, code, name, nature, is_postable, valid_from) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000094', '1.5', 'IIBB a cuenta (SIRCUPA)', 'ACTIVO', true, '2026-12-01')
ON CONFLICT (code) DO NOTHING;
