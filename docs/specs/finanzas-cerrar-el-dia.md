# Spec — Finanzas: flujo "Cerrar el día" (stepper)

> Guía de navegación para el cierre diario: un stepper que encadena Ingresos → Comisiones → Pagar → Cierre con "Siguiente →". No valida ni auto-avanza (versión informativa, no juzga "hecho"). No toca la landing, el prode ni la lógica de negocio.

## 1. Problema

El dueño opera el cierre diario como una secuencia (Ingresos → Comisiones → Pagar → Cierre) pero cada paso es una pantalla separada: hay que abrir el menú, ubicar la siguiente y re-ubicarse. Ya hay hash routing + keep-alive + card "Hoy"; falta **guiar** el recorrido para no reconstruir "qué sigue" de memoria.

## 2. Objetivo

- Un **stepper** visible solo en las 4 pantallas del flujo del día, arriba del contenido:
  - Muestra los 4 pasos y cuál es el actual ("Cerrar el día · 2/4").
  - Pasos cliqueables (saltar a cualquiera).
  - Botón "Siguiente: {paso} →" que navega al siguiente (ausente en Cierre, el último).

## 3. Alcance incluido / excluido

**Incluido:** componente `FlujoDelDia` + render en el shell (solo cuando la vista es Ingresos/Comisiones/Pagar/Cierre).

**Excluido:**
- Auto-avance o marcar pasos como "completado" (requeriría juzgar "hecho"; contradice la versión informativa elegida).
- "Finalizar" que cierre períodos o valide. El último paso (Cierre) simplemente no tiene "Siguiente".
- Modificar las 4 pantallas en sí.

## 4. Archivos

| Archivo | Cambio |
|---|---|
| `src/finanzas/ui/FlujoDelDia.tsx` | Crear. Stepper de 4 pasos + "Siguiente →". |
| `src/finanzas/ui/FinanzasShell.tsx` | Renderizar `FlujoDelDia` sobre el contenido (reusa `navigate`). |

## 5. Criterios de aceptación

- En Ingresos/Comisiones/Pagar/Cierre aparece el stepper arriba; en Tablero/Agenda/etc. no aparece.
- El paso actual queda resaltado y se muestra "· X/4".
- "Siguiente →" lleva al paso siguiente en orden; en Cierre no hay botón "Siguiente".
- Clic en cualquier paso navega a esa pantalla (hash).
- `npm run typecheck` y `npm run build` pasan.

## 6. Riesgos

| Riesgo | Tratamiento |
|---|---|
| Pasos cliqueables permiten "saltear" pasos | Es intencional (control y libertad). La versión informativa no impone orden. |
| Duplicar el orden del flujo con el nav (`Operación del día`) | Ambos usan la misma secuencia; se duplica adrede (4 items). Si cambia el flujo, actualizar ambos. |
| "Siguiente" no garantiza que el paso esté completo | Correcto por diseño: avance manual, el dueño decide cuándo avanzar. |
