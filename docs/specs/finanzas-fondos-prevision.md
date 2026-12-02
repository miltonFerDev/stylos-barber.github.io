# Spec — Finanzas: fondos de previsión / ahorro ("Apartados")

> Registrar fondos de previsión o ahorro que son **apéndices de una cuenta** (ej. "Sueldos" dentro de Mercado Pago). Funciona como el dinero apartado de Mercado Pago: se crea un fondo, se le ingresa plata, se le extrae cuando se necesita y, con esa plata, se paga lo que se quiera. No toca landing ni prode.

## Contexto y decisión contable (D2 — cerrada)

Apartar dinero dentro de la **misma** cuenta financiera **no es un evento contable**: la plata no sale de la cuenta, no cambia el activo ni el resultado. Por eso los movimientos del fondo **no generan** `journal_entries`, `account_movements` ni aparecen en Libro Diario ni Resultado. Viven en tablas propias, fuera del núcleo contable (mismo principio que `income_forecasts`: proyección/gestión, no libro).

El único evento contable real es el **pago** (gasto + salida de caja), que ya existe y no se toca en su lógica.

- **Disponible de una cuenta** = saldo teórico de `account_movements` − Σ saldos de fondos `ACTIVO` de esa cuenta.
- La **conciliación** (`daily_closings`) sigue siendo sobre el **saldo total** (apartado + disponible). No cambia.

## Decisiones cerradas

| # | Decisión | Resolución |
|---|---|---|
| D1 | ¿El fondo reduce el disponible? | **Sí** (apartado de MP). |
| D2 | ¿Movimientos del fondo generan asiento? | **No** (no es evento contable). |
| D3 | ¿Varios fondos por cuenta? | **Sí**. |
| D4 | Pago desde el fondo | **Directo** (un solo paso): el pago consume el fondo y sale la plata de la cuenta. |
| D5 | ¿Bloqueo de pagar más que el disponible? | MVP: solo mostrar "reservado". Bloqueo = fase 2. |
| D6 | Nombre | UI "Apartados"; tablas `reserve_funds` / `reserve_fund_movements`; rutas `/api/finanzas/reservas/*`. |

## Alcance

**Incluido:**
- Crear fondo (nombre + cuenta propietaria + moneda), anular (solo si saldo 0).
- Ingresar (apartar) y extraer (liberar) dinero del fondo.
- **Pagar directo desde el fondo**: `POST /api/finanzas/pagos` acepta `fundId` opcional.
- Mostrar "disponible" en Tablero descontando lo apartado (con columna "apartado").

**Excluido:**
- Bloqueo de pagos por encima del disponible (fase 2).
- Cálculo automático del monto del fondo (ej. desde el sueldo). El monto se ingresa a mano.
- Interacción con capacidad de inversión (`fondos_protegidos` de la previsión) — queda anotado como pendiente, no se implementa.

## Modelo de datos

```sql
-- 041_reserve_funds.sql
CREATE TABLE public.reserve_funds (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES public.accounts(id),
  name        text NOT NULL,
  currency    text NOT NULL,
  status      text NOT NULL DEFAULT 'ACTIVO' CHECK (status IN ('ACTIVO','ANULADO')),
  created_by  uuid REFERENCES public.users(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.reserve_fund_movements (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fund_id              uuid NOT NULL REFERENCES public.reserve_funds(id),
  effective_date       date NOT NULL,
  amount               numeric(18,2) NOT NULL CHECK (amount > 0),
  direction            text NOT NULL CHECK (direction IN ('IN','OUT')),
  currency             text NOT NULL,
  source_document_type text NOT NULL,           -- 'manual' | 'payment'
  source_document_id   text,                    -- null manual; = payment.id cuando paga
  idempotency_key      text NOT NULL UNIQUE,
  created_by           uuid REFERENCES public.users(id),
  created_at           timestamptz NOT NULL DEFAULT now()
);
```

RLS: replicar el patrón de `accounts` — lectura para `VIEW_BALANCES` (DIRECCION/TESORERIA/CONTADOR), escritura para `MANAGE_RESERVE_FUNDS` (nueva action). Anon sin permisos.

## Lógica de dominio (pura, testeable) — `src/finanzas/domain/reserve-funds.ts`

- `fundBalance(movements) = Σ IN − Σ OUT` (en minor).
- `canWithdraw(balanceMinor, amountMinor)` → `INSUFFICIENT_FUNDS` si `amount > balance`.
- `activeReservedByAccount(funds, movements)` → `Map<accountId, minor>`.
- Validación de `name` no vacío y `currency` en `{ARS, USD}` (mismo estilo que `accounts.ts`).

## Servicio — `src/finanzas/application/reserve-funds-service.ts`

`ReserveFundsService` con dependencias `{ funds, movements: ReserveFundMovementRepository, masters, authorize, audit, createId }`:

- `createFund(ctx, cmd)` → authorize `MANAGE_RESERVE_FUNDS`; valida cuenta PROPIA vigente; crea fondo `ACTIVO`.
- `deposit(ctx, cmd)` (ingresar) → `MANAGE_RESERVE_FUNDS`; valida fondo `ACTIVO`; registra `IN`.
- `withdraw(ctx, cmd)` (extraer) → `MANAGE_RESERVE_FUNDS`; valida `canWithdraw` (no dejar saldo negativo); registra `OUT`.
- `annul(ctx, cmd)` → `MANAGE_RESERVE_FUNDS`; solo si saldo 0 (`FUND_NOT_EMPTY`); pasa a `ANULADO`.
- `pay(ctx, cmd)` → **no expuesto directo**; el pago desde el fondo se resuelve en `PaymentsService` (abajo). Este servicio solo expone `fundBalance` para que el pago valide.

Auditoría: `FUND_CREATED`, `FUND_DEPOSIT`, `FUND_WITHDRAW`, `FUND_ANNULLED`.

## Integración con pago (pagar directo desde el fondo)

1. `RegisterPaymentCommand` gana `fundId?: string`.
2. `PaymentsService` gana dependencia opcional `funds: ReserveFundRepository` (findById + balance).
3. En `registerPayment`, si `fundId` presente:
   - Resolver fondo; debe ser `ACTIVO` y `fund.account_id === command.accountId`.
   - Validar `fundBalance >= amount` → `INSUFFICIENT_FUNDS` (antes de postear el asiento).
   - Tras registrar pago + movimiento + asiento (igual que hoy), registrar `reserve_fund_movement` `OUT` con `source_document_type='payment'`, `source_document_id=paymentId`.
4. `idempotency_key` del movimiento del fondo = `ctx.idempotencyKey`. El cortocircuito por idempotencia del pago (que ya existe al inicio) evita duplicar el movimiento.
5. Sin `fundId`: comportamiento idéntico al actual (retrocompatible).

> **Atomicidad (opción 2 — completar por idempotencia):** hoy `registerPayment` hace escrituras secuenciales sin transacción SQL (patrón heredado del módulo). El riesgo puntual es que el pago se guarde y el descuento del fondo falle; al reintentar, el cortocircuito por idempotencia del pago retorna antes de descontar el fondo. Se resuelve haciendo el descuento **idempotente e independiente del cortocircuito**: `PaymentsService` recibe una dependencia `funds` con `findMovementByIdempotencyKey` y `recordWithdrawal`; antes de insertar el `reserve_fund_movement` se chequea si ya existe con ese `idempotency_key` (en ambos caminos: normal y de reintento). En el camino de reintento (pago ya existe), si `fundId` está presente se llama a `ensureFundMovement`, que inserta el descuento si falta. El pago y el fondo comparten la misma `idempotency_key`, así el reintento **completa** la operación en vez de abortarla. La transacción SQL real (RPC) queda como hardening pendiente, fuera de este spec.

## Disponible en Tablero

`ReportsService.availabilityReport` gana dependencia `funds: ReserveFundRepository`:

- Restar de cada línea `balance` el saldo de los fondos `ACTIVO` de esa cuenta; exponer `reserved` por línea.
- `totalAvailable` = Σ (net − reserved) para cuentas `PROPIA` + `isAvailable`.

## Archivos

| Capa | Archivo |
|---|---|
| Migración | `supabase/migrations/041_reserve_funds.sql` (tablas + RLS + recrear `reset_finanzas_data()` para truncar las 2 tablas nuevas) |
| Dominio | `src/finanzas/domain/reserve-funds.ts` + `__tests__/reserve-funds.test.ts` |
| Permisos | `src/finanzas/domain/permissions.ts` (+action `MANAGE_RESERVE_FUNDS` y fila en `RBAC_MATRIX`) |
| Servicio | `src/finanzas/application/reserve-funds-service.ts` + `__tests__/reserve-funds-service.test.ts` |
| Pagos | `src/finanzas/application/payments-service.ts` (+`fundId`, +dependencia `funds`) + tests |
| Repositorios | `src/finanzas/repositories/supabase-repositories.ts` (+`SupabaseReserveFundRepository`, `SupabaseReserveFundMovementRepository`) |
| Container | `src/finanzas/presentation/container.ts` (cablear repo + servicio + `PaymentsService.funds`) |
| Presentación | `src/finanzas/presentation/reservas.ts` (nuevo) |
| Rutas | `src/pages/api/finanzas/reservas.ts`, `reservas/[id]/ingresar.ts`, `reservas/[id]/extraer.ts`, `reservas/[id]/anular.ts` |
| UI | `src/finanzas/ui/Apartados.tsx` (nuevo) + `FinanzasNav.tsx` + `FinanzasShell.tsx` (+1 vista `'apartados'`) |
| Pagos UI | `src/finanzas/ui/RegistrarPago.tsx` (selector "Fondo (opcional)") |
| Tablero | `src/finanzas/ui/TableroDireccion.tsx` (mostrar "apartado" / disponible) |

## Endpoints

| Método | Ruta | Acción |
|---|---|---|
| GET | `/api/finanzas/reservas` | Listar fondos con saldo + cuentas PROPIAS |
| POST | `/api/finanzas/reservas` | Crear fondo |
| POST | `/api/finanzas/reservas/[id]/ingresar` | Ingresar (apartar) |
| POST | `/api/finanzas/reservas/[id]/extraer` | Extraer (liberar) |
| POST | `/api/finanzas/reservas/[id]/anular` | Anular (solo saldo 0) |
| POST | `/api/finanzas/pagos` | Ganó `fundId` opcional (pagar desde fondo) |

## Criterios de aceptación

1. Creo un fondo "Sueldos" en Mercado Pago; le ingreso $X; su saldo sube y el disponible de MP baja $X.
2. Extraigo $Y del fondo; su saldo baja y el disponible sube $Y.
3. Extraer más que el saldo del fondo → error `INSUFFICIENT_FUNDS`.
4. Pago $Z "desde el fondo": el pago se registra normal (sale de MP), el saldo del fondo baja $Z y aparece **un solo** asiento (el del pago).
5. Los movimientos del fondo **no** aparecen en Libro Diario ni en Resultado.
6. Anular un fondo con saldo distinto de 0 → error `FUND_NOT_EMPTY`.
7. Usuario sin rol DIRECCION/TESORERIA no puede crear/ingresar/extraer/anular (RLS + authorize).
8. `npm run typecheck`, `npm run test` y `npm run build` pasan.

## Riesgos

| Riesgo | Tratamiento |
|---|---|
| Doble conteo (fondo + saldo) | El disponible se **calcula** (`net − reserved`), nunca se guarda; la conciliación sigue sobre saldo total. |
| Atomicidad pago+movimiento de fondo | Opción 2: `ensureFundMovement` idempotente con la misma `idempotency_key`; el reintento completa en vez de abortar. |
| Confundir "apartar" con "transferir" | UI con microcopy: "queda en la cuenta, solo reservado". |
| `reset_finanzas_data` deja fondos huérfanos | `041` recrea la función con las 2 tablas en el TRUNCATE (039 ya aplicada, no se edita). |
| Romper `PaymentsService` existente | `fundId` opcional y dependencia opcional; sin `fundId` el flujo es idéntico. |

## Pendiente (no se implementa ahora)

- Bloquear pagos por encima del disponible (fase 2).
- Pesar los apartados en la capacidad de inversión (`fondos_protegidos` de `forecast`).
- Cálculo automático del monto desde el sueldo configurado.
