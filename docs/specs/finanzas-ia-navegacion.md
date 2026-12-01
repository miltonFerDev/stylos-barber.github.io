# Spec — Finanzas: IA de navegación (agrupar + hash routing)

> Reorganizar las pantallas de `/finanzas` para que reflejen el flujo diario real y hacer la navegación recuperable (atrás / refresh / deep-link). No se toca lógica de negocio, auth ni la landing.

## 1. Problema

El menú de `/finanzas` es una lista plana de 11 pantallas ordenadas por entidad, pero el dueño opera una **secuencia de tareas** (Ingresos → Comisiones → Pagar → Cierre) y usa **varias pantallas por sesión**. Consecuencias:

- El orden del menú no coincide con el flujo del día (documentado en `docs/guia-de-uso.md` §2.3), obligando a reconstruir "qué sigue" de memoria.
- La navegación es `useState` interno en `FinanzasShell`: el botón "atrás" del navegador no funciona entre pantallas, un refresh te devuelve siempre a Tablero, y no hay deep-link ni bookmark.

## 2. Objetivo

- Agrupar el nav en 3 secciones ordenadas por uso: **Operación del día** → **Consultas** → **Administración**.
- Navegación por **hash** (`#ingresos`, `#cierre`, …) para recuperar: back del navegador, refresh que conserva la pantalla, y deep-link.

## 3. Alcance incluido / excluido

**Incluido:**
- Agrupar/reordenar el nav (sidebar escritorio + drawer móvil).
- Hash routing en `FinanzasShell` (atrás / refresh / deep-link).
- **Keep-alive** de las pantallas con borrador (Ingresos, Comisiones, Pagar, Cierre, Fondos, Inversiones, Transferencias, Nueva obligación): se mantienen montadas al salir para no perder lo cargado. Las de solo lectura (Tablero, Agenda, Libro diario) se remontan en cada visita para mostrar datos frescos.

**Excluido (diferido):**
- **Checklist "qué falta hoy"** en el Tablero. Requiere backend (señal de "devengué comisiones hoy" y "hice cierre hoy") + una decisión de negocio (qué cuenta como "pendiente" cuando no hay barberos trabajando o no se cierra todos los días).
- **Flujo "Cerrar el día"** encadenado (wizard).

## 4. Archivos

| Archivo | Cambio |
|---|---|
| `src/finanzas/ui/FinanzasNav.tsx` | Agregar `GROUPS` (3 secciones). Renderizar grupos en sidebar y drawer. Mantener `ITEMS` exportado (lo usa `ReportarProblema`). |
| `src/finanzas/ui/FinanzasShell.tsx` | Navegación por hash + keep-alive de vistas con borrador (`.filter` sobre `VIEW_KEYS` con `hidden`). |

## 5. Criterios de aceptación

- El nav (escritorio y móvil) muestra 3 secciones en este orden: **Operación del día** (Ingresos, Comisiones, Pagar, Cierre), **Consultas** (Tablero, Agenda, Libro diario), **Administración** (Nueva obligación, Transferencias, Fondos, Inversiones).
- Clic en una pantalla cambia el hash (`#ingresos`, …) y renderiza esa vista.
- Botón "atrás" del navegador vuelve a la pantalla anterior; refresh conserva la pantalla actual.
- Cargar `#cierre` directamente abre la pantalla Cierre; hash inválido o vacío cae a Tablero.
- Al salir de una pantalla de carga (p. ej. Ingresos a medio completar) y volver, el borrador se conserva. Volver a Tablero/Agenda/Libro siempre muestra datos frescos.
- "¿Algo no funciona?" (`ReportarProblema`) sigue mostrando la etiqueta correcta de la vista actual.
- `npm run typecheck` y `npm run build` pasan.

## 6. Riesgos

| Riesgo | Tratamiento |
|---|---|
| Hash vacío en la primera carga | `viewFromHash()` devuelve `'tablero'` por defecto. |
| Hash inválido (typo, link viejo) | Valida contra la lista de vistas conocidas; cae a `'tablero'`. |
| Perder el export `ITEMS` rompe `ReportarProblema` | Se mantiene `ITEMS` sin cambios y `GROUPS` lo referencia por `view`. |
