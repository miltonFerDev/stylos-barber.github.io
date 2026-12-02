-- =====================================================
-- Migration 042: Finanzas — propina en pago de comisiones
-- =====================================================
-- Permite sumar una propina al pago de una comisión a barbero.
-- La propina es un gasto extra (línea 5.1) que ya está incluida en
-- el ingreso diario, por lo que no genera asiento de ingreso propio.
-- `amount` sigue siendo la comisión (lo que reduce el pendiente);
-- `tip` es la propina (extra, no reduce pendiente).
-- =====================================================

ALTER TABLE public.commission_payments
  ADD COLUMN IF NOT EXISTS tip numeric(18,2) NOT NULL DEFAULT 0;
