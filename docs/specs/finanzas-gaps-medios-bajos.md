# Spec — Finanzas: exponer gaps medios/bajos del audit

> Cerrar los gaps del audit que son "medios" y "bajos": confirmar monto definitivo, gestión de períodos, log de auditoría, estado de resultados y reintegro de fondos externos. Todos los servicios ya existen en el dominio; falta endpoint + UI. No toca landing/prode.

## Alcance (5 gaps)

| # | Feature | Servicio (ya existe) | UI |
|---|---|---|---|
| 2 | Confirmar monto definitivo (estimada→real) | `confirmDefinitiveAmount` | Botón en Agenda para obligaciones estimadas |
| 3 | Gestión de períodos (abrir/revisión/cerrar/reabrir) | `openPeriod/submitForReview/closePeriod/reopenPeriod` | Pantalla "Períodos" |
| 5 | Ver log de auditoría | `ReportsService.auditLog` (nuevo) + `AuditQueryRepository.findAll` | Pantalla "Auditoría" |
| 6 | Estado de resultados | `incomeStatement` | Pantalla "Resultado" (selector de período) |
| 7 | Reintegro de fondos externos | `registerReimbursement` | Modo "Reintegro" en Fondos |

## Archivos

| Capa | Archivo |
|---|---|
| Dominio/servicio | `reports-service.ts` (add `isEstimated` a `ObligationLine`, `auditLog`), `supabase-repositories.ts` (`findAll` en audit query) |
| Presentación | `obligaciones.ts` (+confirmar), `periodos.ts` (nuevo), `auditoria.ts` (nuevo), `resultado.ts` (nuevo), `fondos.ts` (+reintegro) |
| Rutas | `obligaciones/[id]/confirmar.ts`, `periodos.ts`, `periodos/[id]/accion.ts`, `auditoria.ts`, `resultado.ts`, `fondos/reintegro.ts` |
| UI | `AgendaTesorería.tsx` (+confirmar), `Periodos.tsx`, `Auditoria.tsx`, `Resultado.tsx` (nuevos), `Fondos.tsx` (+reintegro), `FinanzasShell.tsx` (+3 vistas), `FinanzasNav.tsx` (+3 items) |

## Criterios de aceptación

- Agenda: obligaciones estimadas muestran "Confirmar monto" (fija el definitivo); las definitivas no.
- "Períodos": listar, abrir, enviar a revisión, cerrar y reabrir (con motivo).
- "Auditoría": lista eventos ordenados por fecha (action, entidad, actor, motivo).
- "Resultado": por período, muestra ingresos/gastos/neto y líneas.
- Fondos → "Reintegro": lista asientos CONFIRMADO elegibles y permite reintegrar.
- `npm run typecheck`, `npm run test` y `npm run build` pasan.

## Riesgos

| Riesgo | Tratamiento |
|---|---|
| Muchas pantallas nuevas en un solo batch | Cada pantalla es read-only o acción simple; se reusan los patrones existentes (fetch + list). |
| `auditLog` necesita `VIEW_AUDIT` | `authorize(ctx, 'VIEW_AUDIT')` como el resto de reportes. |
| Reintegro cambia estado a `REINTEGRADO` (irreversible) | Es la semántica del dominio; se muestra solo para asientos `CONFIRMADO`. |
