# Spec — Finanzas: anular obligación

> Exponer en la UI la operación de anular una obligación (ya existe en el dominio: `ObligationsService.annulObligation`). Responde a "¿cómo corrijo el monto de una obligación?" → anular con motivo y recargar. No toca la landing ni el prode.

## 1. Problema

El dominio soporta `annulObligation` (anular con motivo) y `confirmDefinitiveAmount` (confirmar estimada), pero **ninguna está expuesta**: solo existe `POST /api/finanzas/obligaciones` (crear). No hay forma de corregir una obligación cargada con monto equivocado.

## 2. Objetivo

- Botón **"Anular"** en la Agenda, sobre cada obligación activa anulable (`PENDIENTE`/`PROGRAMADA`), con **motivo obligatorio** (dos pasos: botón → campo motivo → confirmar).
- Endpoint `POST /api/finanzas/obligaciones/:id/anular`.

## 3. Alcance incluido / excluido

**Incluido:** endpoint + handler + botón "Anular" en Agenda + `reload` en `useFinanzasFetch` (para refrescar tras anular).

**Excluido (diferido):**
- `confirmDefinitiveAmount` (confirmar monto definitivo de una estimada) — requiere exponer `isEstimated` en el reporte; es un flujo aparte.
- Gestión de períodos, alta de maestros, log de auditoría y estado de resultados (gaps #3–#6 del audit, se priorizan aparte).

## 4. Archivos

| Archivo | Cambio |
|---|---|
| `src/finanzas/presentation/obligaciones.ts` | `handleAnularObligacion` (parsea `reason`, delega en `annulObligation`). |
| `src/pages/api/finanzas/obligaciones/[id]/anular.ts` | Crear. Ruta POST. |
| `src/finanzas/ui/useFinanzasFetch.ts` | Devolver `reload` (re-ejecuta el fetch). |
| `src/finanzas/ui/AgendaTesorería.tsx` | Botón "Anular" + motivo inline + `reload()` al confirmar. |

## 5. Criterios de aceptación

- En la Agenda, las obligaciones `PENDIENTE`/`PROGRAMADA` muestran "Anular"; al confirmar con motivo, pasan a `ANULADA` y desaparecen de la lista.
- Obligaciones `PARCIAL`/`VENCIDA`/`PAGADA`/`ANULADA` **no** muestran "Anular".
- Sin motivo no se puede anular (`MISSING_REASON`).
- Un usuario sin `MODIFY_OBLIGATION` recibe 403.
- `npm run typecheck`, `npm run test` y `npm run build` pasan.

## 6. Riesgos

| Riesgo | Tratamiento |
|---|---|
| Anular es irreversible (no se "revierten" las obligaciones, se anulan) | Es la semántica del dominio; el motivo queda en auditoría. |
| `reload` en `useFinanzasFetch` re-ejecuta el fetch | Es idempotente (GET); no rompe Tablero/Agenda (que no lo usan aún). |
