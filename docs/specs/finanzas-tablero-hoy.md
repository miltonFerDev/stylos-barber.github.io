# Spec — Finanzas: card "Hoy" en el Tablero (informativo)

> Agregar al Tablero un resumen informativo de la actividad del día (ingresos, comisiones, último cierre). No juzga si falta algo: solo muestra hechos. No toca la landing, el prode ni la lógica de negocio existente.

## 1. Problema

El Tablero muestra disponibilidad y obligaciones, pero no responde "¿qué cargué hoy?". El dueño abre la app y no tiene de un vistazo si ya registró los ingresos/comisiones del día ni cuándo fue su último cierre. Versión **informativa** (elegida): muestra hechos, sin "te falta".

## 2. Objetivo

- Card "Hoy" al tope del Tablero con:
  - **Ingresos de hoy** (suma de ingresos `CONFIRMADO` con `effectiveDate = hoy`).
  - **Comisiones de hoy** (suma de comisiones devengadas `CONFIRMADO` con `effectiveDate = hoy`).
  - **Último cierre** (fecha del `daily_closing` más reciente, o "Sin cierres").

## 3. Alcance incluido / excluido

**Incluido:** cálculo en dominio + servicio de reportes + endpoint `dashboard` + card en el Tablero.

**Excluido (diferido):**
- Versión "nagging" ("te falta…"). **Dato de negocio registrado:** se trabaja de martes a sábado. Sirve para una futura versión que compute "estado esperado" en días hábiles.
- "hace N días" relativo (se muestra la fecha, no el delta).
- Cualquier lógica de cierre automático o recordatorio.

## 4. Archivos

| Archivo | Cambio |
|---|---|
| `src/finanzas/domain/reports.ts` | `DailyStatus` + `computeDailyStatus(incomes, commissions, closings, today, currency)`. |
| `src/finanzas/application/closings-service.ts` | Agregar `findAll()` al tipo `DailyClosingRepository`. |
| `src/finanzas/application/reports-service.ts` | Método `dailyStatus(ctx)` + deps `incomes`, `commissions`, `closings`. |
| `src/finanzas/repositories/supabase-repositories.ts` | `findAll()` en `SupabaseDailyClosingRepository`. |
| `src/finanzas/presentation/container.ts` | Cablear `incomesRepo`, `commissionsRepo`, `closingsRepo` en `ReportsService`. |
| `src/finanzas/presentation/dashboard.ts` | Incluir `dailyStatus` en la respuesta. |
| `src/finanzas/ui/TableroDireccion.tsx` | Card "Hoy" al tope. |
| `src/finanzas/domain/__tests__/reports.test.ts` | Test de `computeDailyStatus`. |

## 5. Criterios de aceptación

- El Tablero muestra "Ingresos de hoy" y "Comisiones de hoy" como montos (0.00 si no hay) y "Último cierre" con la fecha o "Sin cierres".
- Solo cuentan registros `CONFIRMADO` (los `REVERTIDO` no suman).
- `dailyStatus` respeta `authorize('VIEW_BALANCES')`.
- `npm run typecheck`, `npm run test` y `npm run build` pasan.

## 6. Riesgos

| Riesgo | Tratamiento |
|---|---|
| "Hoy" en UTC vs hora local (Argentina) | Se usa la misma convención que el resto (`toISOString().slice(0,10)`), consistente con `Fondos`/`Ingresos`. No se corrige acá; queda como deuda conocida. |
| "Último cierre" se infiere de `daily_closings`, no de `reconciliations` | Correcto: las reconciliaciones solo existen cuando hubo diferencia; el cierre siempre crea `daily_closing`. |
| Días sin actividad (lunes/domingo) | No aplica: versión informativa no interpreta días hábiles. |
