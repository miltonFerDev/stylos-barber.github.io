# Spec — Finanzas: configuración inicial y reinicio de registros

> Poner en marcha la app desde cero: cargar saldos iniciales (asiento de apertura) y poder reiniciar los registros a cero. No toca la landing ni el prode. Fase: Spec (requiere aprobación antes de Apply).

## 1. Problema

Hoy la apertura es un **hack de seed SQL**: `020_finanzas_seed_maestros.sql` inyecta saldos como `account_movements` crudos (`source_document_type='seed'`, `journal_entry_id=NULL`), sin asiento balanceado. Eso rompe la invariante de partida doble y no sirve para producción.

Faltan dos capacidades:
1. **Configuración inicial**: establecer de dónde arranca el negocio (saldos por cuenta + deudas existentes) y recién ahí empezar el uso normal.
2. **Reinicio a cero**: borrar toda la operación y volver a empezar (existe `038_reset_finanzas_demo.sql`, pero es SQL de demo, no una acción protegida en la app).

## 2. Objetivo

- Un **asiento de apertura** balanceado y reversible que fije el saldo inicial de cada cuenta propia disponible.
- Un **flag** `app_initialized` en `settings_parameters` que gatea el "modo configuración".
- Una **acción admin "Reiniciar registros"** que trunca toda la operación y devuelve el flag a `false`.

## 3. Diseño

### 3.1 Asiento de apertura

Un único asiento (`source_document_type='opening_balance'`), posteado al período abierto vigente:

| Lado | Cuenta contable | Monto |
|---|---|---|
| Debe | cada cuenta propia disponible (`1.1.x`) | su saldo inicial |
| Haber | `3.1 Aportes de propietarios` (PATRIMONIO) | suma total |

- Genera un `account_movements` (`IN`) por cuenta, atado al asiento.
- Solo cuentas con saldo inicial **> 0**; las de $0 no generan línea ni movimiento.
- **Reversible** (reverse entry + motivo), igual que todo en la app. Nunca se edita.
- Contrapartida `3.1`: **reusa** la cuenta existente del plan de cuentas. *(Revisa mi sugerencia anterior de "cuenta específica": el plan ya tiene `3.1 Aportes de propietarios`, que es el hogar natural. Si querés distinguir "capital inicial" de "aportes del día a día", creamos una `3.x` dedicada — por defecto `3.1`.)*

### 3.2 Flag de inicialización

`settings_parameters` con `key='app_initialized'`, `value='true'|'false'` (tabla key-value ya existente; no se crea tabla nueva). Si no existe la fila, se considera `false` (sin configurar).

### 3.3 Gate en el shell

- `FinanzasShell` consulta el flag al entrar.
- Si `false`: muestra la pantalla **Configuración inicial** (saldos + nota para cargar obligaciones) con un banner persistente. El nav sigue accesible para cargar obligaciones/maestros.
- "Guardar y empezar" postea el asiento de apertura y setea el flag `true` → uso normal.

### 3.4 Reinicio de registros

- RPC `public.reset_finanzas_data()`: `SECURITY DEFINER`, chequea `is_admin()`, trunca en orden FK-safe (misma lista que `038`) y setea `app_initialized='false'`.
- Endpoint `POST /api/finanzas/reset` → llama la RPC.
- UI: botón **admin-only** con confirmación fuerte (dos pasos / escribir "reiniciar").

## 4. Alcance incluido / excluido

**Incluido:** asiento de apertura, flag + gate, acción de reinicio, pantalla de configuración, obligaciones iniciales vía `AltaObligacion` (reuso, sin form nuevo).

**Excluido (diferido):**
- Comisiones pendientes e inversiones iniciales (se cargan backdated con las pantallas existentes).
- Saldos iniciales negativos (p. ej. descubierto bancario) y cuentas en USD (multi-moneda rompe el balance; v1 solo ARS).
- Wizard multi-paso fancy; es una sola pantalla.

## 5. Archivos

| Archivo | Cambio |
|---|---|
| `supabase/migrations/039_configuracion_inicial.sql` | Crear. RPC `reset_finanzas_data()` + grant a authenticated. |
| `src/finanzas/domain/opening.ts` | Crear. `OpeningBalance`, `buildOpeningEntry()` (líneas balanceadas + validación). |
| `src/finanzas/domain/__tests__/opening.test.ts` | Crear. Tests de balance y validación. |
| `src/finanzas/application/opening-service.ts` | Crear. `OpeningService.registerOpeningBalances(ctx, cmd)` + reversión. |
| `src/finanzas/application/__tests__/opening-service.test.ts` | Crear. Tests del servicio. |
| `src/finanzas/presentation/opening.ts` | Crear. `handleSetup` (GET) + `handleOpening` (POST). |
| `src/finanzas/presentation/reset.ts` | Crear. `handleReset` (POST, admin). |
| `src/finanzas/presentation/container.ts` | Cablear `OpeningService` + repos necesarios. |
| `src/pages/api/finanzas/setup.ts`, `opening.ts`, `reset.ts` | Crear. Rutas. |
| `src/finanzas/ui/ConfiguracionInicial.tsx` | Crear. Pantalla de saldos iniciales + "Guardar y empezar". |
| `src/finanzas/ui/FinanzasShell.tsx` | Gate por flag + vista `configuracion` + botón reset (admin). |
| `docs/guia-de-uso.md` | Documentar configuración inicial y reinicio. |

## 6. Criterios de aceptación

- Con flag `false`, el shell abre en Configuración inicial; con `true`, en Tablero normal.
- Cargar saldos `>0` y "Guardar y empezar" postea **un** asiento balanceado (debe = haber) y movimientos `IN` por cuenta; el Tablero muestra los saldos.
- Saldo `0` en todas las cuentas: no hay asiento, pero el flag pasa a `true` (la app arranca igual).
- "Reiniciar registros" (admin) deja el Tablero en $0, vacía obligaciones/libro/comisiones/etc., conserva maestros y períodos, y vuelve a `app_initialized=false`.
- Un usuario no-admin no puede ejecutar el reset (403/RLS).
- `npm run typecheck`, `npm run test` y `npm run build` pasan.

## 7. Riesgos

| Riesgo | Tratamiento |
|---|---|
| Seed demo (`020`/`038`) mezclado con producción | El reset trunca también los movimientos `source='seed'`. En producción no se corre el seed; el asiento real lo reemplaza. |
| Reset destructivo e irreversible | Solo admin (`is_admin()` en la RPC) + confirmación de dos pasos en UI. No es "revertible" (es un wipe explícito). |
| Asiento de apertura necesita período abierto | Prerequisito: que exista un período abierto. Si no hay, se devuelve error claro ("creá un período abierto"). El reset conserva `accounting_periods`. |
| "Hoy" en UTC vs hora local | El asiento usa la fecha de apertura elegida por el usuario, no la fecha del servidor. |
| Flag `app_initialized` versionado | `settings_parameters` guarda filas versionadas; el gate lee la **vigente** (`valid_to IS NULL`). |

## 8. Decisiones tomadas por defecto (reversibles)

| # | Decisión | Default |
|---|---|---|
| D1 | Cuenta contable de apertura | `3.1 Aportes de propietarios` |
| D2 | Gate | flag `app_initialized` en `settings_parameters` |
| D3 | Obligaciones iniciales | reuso `AltaObligacion`, sin form nuevo |
| D4 | Alcance | saldos + obligaciones; comisiones/inversiones iniciales diferidas |
| D5 | Reset conserva | maestros + identidad + períodos + settings; borra todo lo transaccional y audit |
