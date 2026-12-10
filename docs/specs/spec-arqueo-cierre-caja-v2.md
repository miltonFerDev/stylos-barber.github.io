# Especificación funcional — Arqueo y cierre de caja (evidencia operativa pre-contable)

**Versión:** 2.0 · **Estado:** decisiones funcionales cerradas — lista para diseño/Apply
**Tipo:** Feature de evidencia operativa pre-contable
**Diseño:** Mobile-first, utilizable habitualmente en escritorio
**Supersede:** `spec-arqueo-cierre-caja-v1.md` (conservada como registro de la propuesta original)
**Referencia visual:** esta especificación es autosuficiente; los wireframes son la fuente de secuencia/jerarquía, no de estética.

---

## 1. Problema y objetivo

### 1.1 Problema

El sistema financiero (`/finanzas`, feature-complete) registra hechos **monetarios** y genera asientos: ingresos por servicios/productos (`incomes.ts`), comisiones a barberos (`commissions.ts`), pagos, transferencias, cierres diarios por cuenta (`closings.ts`). Pero hay información **operativa** que hoy nadie captura de forma estructurada y que el libro no puede ni debe guardar:

1. **Cantidades** (conteo de servicios y productos vendidos), que el libro no almacena (solo importes).
2. **Desglose por barbero** de `Base + Comisión + Propina` y el `% observado`, es decir, la evidencia de cómo se llega a la comisión. El libro solo guarda la comisión como total por barbero.
3. **Arqueo de caja con traspaso de custodia** (quién entrega / quién recibe) en un instante determinado, distinto del cierre contable (que compara saldo teórico vs real por cuenta).

Sin esta captura, el dueño depende de planillas sueltas o de memoria para justificar lo que luego registra en `/finanzas`.

### 1.2 Objetivo

Incorporar dos procedimientos de captura de **evidencia operativa**:

1. **Arqueo de caja:** registrar un conteo realizado en un momento determinado, junto con la identificación de quienes entregan y reciben su responsabilidad.
2. **Cierre de caja operativo:** registrar la actividad de una jornada mediante un flujo guiado de seis pasos: personal activo, importes declarados, comparación con una fuente externa, pagos, ingresos adicionales, egresos y revisión final.

Ambos procedimientos priorizan una carga rápida, clara y verificable.

### 1.3 Naturaleza (decisión cerrada)

- Esta feature **complementa** `/finanzas` como **evidencia operativa pre-contable**.
- **No genera asientos contables** ni constituye un libro de contabilidad. Sus registros son respaldo consultable para comprobaciones y tratamientos posteriores.
- **Relación con `/finanzas`: referencia manual.** La evidencia se captura y queda consultable; los asientos se registran aparte en `/finanzas` (Ingresos, Comisiones, Pagar, Cierre) como hoy. **Sin integración automática ni escritura en el libro.**
- **Modelo de datos autónomo:** la evidencia usa entidades propias; no reutiliza `persons` ni `audit_events` del sistema contable. Tiene su propia identidad de integrantes y su propio historial de cambios. **Sí** reutiliza la autenticación/login y la convención de importes (unidades menores).
- **Arqueo independiente del cierre contable:** el arqueo es un traspaso de custodia (quién entrega/recibe). No alimenta el `realBalance` del cierre diario de `/finanzas`.

---

## 2. Terminología y desambiguación

- **Jornada:** fecha operativa a la que se atribuyen los datos. Puede diferir de la fecha/hora técnica de registro.
- **Arqueo:** observación puntual de cantidades e importes al momento de contar, con traspaso de custodia.
- **Cierre de caja operativo:** declaración consolidada de una jornada, completada mediante seis pasos. **No es** el cierre diario contable de `/finanzas` (`daily_closings`), que compara saldo teórico vs real por cuenta.
- **Integrante:** persona del equipo seleccionable para registro y liquidación. Se modela de forma **autónoma** (no es la entidad `persons` del libro). El nombre concreto del rol es configurable y no afecta a las reglas.
- **Base:** importe declarado manualmente para calcular o justificar una comisión.
- **Comisión declarada:** importe declarado manualmente; no es sustituido automáticamente por un porcentaje configurado. **No es** la comisión devengada del libro (`commissions.ts`), que es un total por barbero con devengo + pago.
- **Propina:** importe declarado manualmente.
- **Porcentaje observado:** `comisión declarada / base × 100`; resultado informativo, no juicio sobre si el importe corresponde.
- **Fuente de referencia:** sistema contra el que una persona compara manualmente su registro. La comparación es **manual** (sin integración automática).
- **Importe a liquidar:** `base + comisión + propina`. Es el valor que se espera pagar al integrante.
- **Egreso:** todo egreso de la jornada **que no sea un pago a integrante** (los pagos se declaran en C3 y no se repiten aquí).
- **Confirmado:** captura completada por quien carga; **no equivale a verificado ni contabilizado**.

Reglas transversales: conservar importes originales, no interpretar diferencias automáticamente como errores, distinguir cantidades de dinero, registrar autoría y cambios, no duplicar importes en los totales y evitar que una edición posterior elimine el dato previamente confirmado.

---

## 3. Alcance

### Incluido

- Formulario de arqueo, confirmación y reporte consultable.
- Asistente de cierre de seis pasos, con posibilidad de volver atrás y revisar lo cargado.
- Selección de integrantes activos; registro y pago por integrante.
- Cálculo derivado del porcentaje de comisión a partir de dos importes ingresados manualmente.
- Declaración manual de coincidencia o discrepancia con una fuente de referencia y su motivo.
- Carga de múltiples ingresos adicionales y egresos.
- Resumen previo a la confirmación.
- Persistencia de borradores y edición posterior a la confirmación, sin pérdida de historial.
- Consulta de registros por fecha e identificador, con datos de autoría y modificaciones (vista + historial).
- Rol nuevo **«Recepción»** con acceso limitado a estos dos procedimientos.

### Excluido

- Generación de asientos, plan de cuentas, devengamientos o conciliación contable automática.
- Cálculo obligatorio de comisiones mediante reglas de porcentajes predeterminadas.
- Integración automática con `/finanzas` ni con la fuente de referencia; la comparación es manual.
- Integración bancaria, lectura automática de terminales de tarjeta o saldo de billeteras.
- Cobros, transferencias o desembolsos reales iniciados desde la aplicación.
- Predicciones, conclusiones automáticas, sanciones o recomendaciones operativas.
- Reutilización de entidades del sistema contable (`persons`, `audit_events`, `accounts`, `daily_closings`); la evidencia es autónoma.
- Impresión, descarga, envío o exportación de reportes (por ahora solo vista + historial).
- Diseño visual final, marca, colores, tipografías, tamaños rígidos o elección de componentes técnicos.

---

## 4. Mapa de navegación

Hay **dos accesos independientes** dentro de la aplicación:

```text
Evidencia operativa
├── Arqueo de caja
│   ├── A1 · Captura de conteo y responsables
│   └── A2 · Reporte de arqueo confirmado
└── Cierre de caja
    ├── C1 · Fecha, conceptos y personal activo
    ├── C2 · Registro por integrante
    ├── C3 · Pago por integrante
    ├── C4 · Ingresos adicionales
    ├── C5 · Egresos
    └── C6 · Resumen y confirmación
```

El arqueo y el cierre **no son pasos de un mismo asistente**. Pueden existir arqueos antes del cierre y potencialmente más de uno en una misma jornada. Los accesos a historial y correcciones pueden resolverse con la navegación existente de la aplicación; esta spec no prescribe una pantalla adicional concreta.

---

## 5. Flujo A — Arqueo de caja

### A1. Formulario de arqueo

**Propósito:** registrar cantidades e importes efectivamente observados en un instante, con traspaso de custodia.

**Orden visual y funcional, de arriba hacia abajo:**

1. **Fecha operativa.** Selector de fecha, inicialmente con la fecha actual. Identifica la jornada; no reemplaza el timestamp real de confirmación.
2. **Título de grupo «Conteo».** Separa los campos cuantitativos de las identidades.
3. **Servicios.** Campo numérico de cantidad entera, mayor o igual a cero. No representa dinero.
4. **Productos.** Campo numérico de cantidad entera, mayor o igual a cero. No representa dinero.
5. **Efectivo.** Campo de importe monetario: dinero físico contabilizado en el momento del arqueo.
6. **Billetera digital.** Campo de importe monetario correspondiente a los cobros reportados por ese medio para el alcance del conteo; no debe confundirse con el saldo total disponible en la cuenta.
7. **Tarjetas.** Campo de importe monetario correspondiente a operaciones registradas por el terminal de cobro (POS/posnet), **no** al saldo de una cuenta bancaria.
8. **Entrega.** Selector de una persona registrada.
9. **Recibe.** Selector de una persona registrada.
10. **Acción primaria «Confirmar».** Valida, guarda el arqueo y conduce a A2.

**Comportamiento:**

- Todos los importes se ingresan manualmente; la pantalla no intenta obtenerlos de bancos ni dispositivos externos.
- La persona que carga debe poder distinguir de forma inequívoca los dos campos de cantidad de los tres campos de dinero.
- Los selectores de entrega y recepción muestran una única persona elegida cada uno.
- La confirmación asigna un identificador único y fecha/hora efectivas de registro, sin tomar esos datos del dispositivo como fuente exclusiva de autoridad si hay servidor.
- El mismo día puede tener diversos arqueos; cada uno conserva su instante e identificación.
- **Obligatoriedad (decisión cerrada):** un campo monetario puede quedar en **0** cuando ese medio no tuvo movimiento; no se bloquea la confirmación por medios sin ingreso. El valor se guarda explícito, no se convierte silenciosamente.
- El arqueo **no** genera asiento ni alimenta el cierre contable de `/finanzas` (decisión cerrada, §1.3).

### A2. Reporte de arqueo

**Propósito:** presentar lo declarado en un formato legible y consultable para comprobación posterior.

**Orden de información:**

1. Encabezado «Arqueo N.º [identificador]».
2. Fecha y hora reales del arqueo/confirmación.
3. Cantidad de servicios.
4. Cantidad de productos.
5. Importe de efectivo.
6. Importe de billetera digital.
7. Importe de tarjetas.
8. Persona que entregó.
9. Persona que recibió.

Los valores se muestran exactamente como se guardaron, con formato de cantidad o moneda según corresponda. El reporte es un registro persistente, no una simple pantalla de éxito. Debe poder volver a consultarse mediante su identificador o la búsqueda de registros existente.

**Modificación (decisión cerrada):** un arqueo confirmado **se puede modificar**, con registro de la modificación (versión anterior, autor, momento y motivo), igual que el cierre (§7).

---

## 6. Flujo C — Cierre de caja operativo

El cierre es un **asistente secuencial de seis pasos**, de una jornada específica. Avanza con «Siguiente» y finaliza únicamente con «Confirmar» en C6. Volver a pasos previos no debe borrar datos válidos ya ingresados. El cierre puede guardarse como borrador y retomarse.

**Unicidad (decisión cerrada):** hay **un solo cierre por jornada**. Si hubo error, se **modifica** (corrección, §7); no se crea un segundo cierre.

### C1. Fecha, categorías y personal activo

**Propósito:** establecer el alcance de la jornada y determinar quiénes requieren registros individuales.

**Orden visual y funcional:**

1. Fecha operativa, seleccionable; por defecto, fecha actual.
2. Dos opciones de selección independientes: **«Servicios»** y **«Productos»**. Indican qué categorías de actividad se consideran en el cierre.
3. Encabezado «Personal activo».
4. Lista vertical de personas configuradas, cada una con casilla de selección.
5. Opción **«Otro»** con identificación suficiente de la persona adicional cuando se selecciona.
6. Botón **«Siguiente»**.

**Comportamiento:**

- Se permite seleccionar una, ambas o las categorías admitidas por el negocio. El requisito de seleccionar al menos una categoría se considera validación.
- Se seleccionan solo las personas que participaron de esa jornada. Las no seleccionadas no aparecen en los pasos individuales posteriores.
- «Otro» no equivale a una fila anónima: debe identificar a la persona de forma que el registro pueda ser reconocido después.
- El orden de integrantes seleccionados se mantiene en C2, C3 y C6.
- Cambiar la selección después de cargar datos individuales requiere advertir si se van a quitar registros ya cargados; nunca eliminarlos silenciosamente.

### C2. Registro por integrante

**Propósito:** documentar los importes calculados manualmente y la corroboración contra una fuente externa.

**Estructura:**

- Se presenta **un integrante activo por vez** como bloque de trabajo principal, con su nombre como encabezado.
- Debajo, dos selecciones de categoría «Servicios» y «Productos», limitadas a las categorías habilitadas en C1.
- A continuación, tres campos monetarios, en este orden: **Base**, **Comisión** y **Propina**.
- Debajo, pregunta **«¿Coincide con el sistema de referencia?»**, con respuestas excluyentes **Sí** y **No**.
- Si la respuesta es **No**, aparece un campo **«Motivo»** para justificar la discrepancia.
- Al completar un integrante se habilita avanzar al siguiente; el avance global «Siguiente» lleva a C3 cuando los integrantes seleccionados están completos.

**Comportamiento:**

- Base, comisión y propina son **importes declarados por quien carga**. La aplicación no recalcula ni reemplaza la comisión escrita por un porcentaje reglamentario.
- Se calcula y presenta el **porcentaje observado** `comisión / base × 100` como dato derivado, idealmente cerca de los campos de base y comisión. Si base es cero, se muestra «No calculable» y no se divide por cero.
- El porcentaje observado no se utiliza para impedir la carga ni para calificar automáticamente el registro como correcto/incorrecto.
- **Relación de categorías (decisión cerrada):** aunque un integrante marque «Servicios» y «Productos», `base/comisión/propina` son **totales conjuntos** del integrante (un único trío de importes), no desglosados por categoría.
- La declaración «Sí/No» responde a una comparación **manual** con una fuente externa. No presupone conexión API.
- Cuando se responde «No», el motivo es obligatorio antes de terminar el paso. El motivo se conserva unido al integrante, jornada y valores declarados.
- Si se modifica la respuesta de «No» a «Sí», se debe evitar que un motivo anterior desaparezca sin traza; la versión confirmada conserva lo que fue declarado.
- El valor y la fuente de referencia son conceptos distintos: **no se sustituye el importe declarado por el de esa fuente**.

### C3. Pago por integrante

**Propósito:** registrar el pago declarado a cada persona y discriminar sus medios.

**Estructura:**

- Se recorren los **mismos integrantes**, en el mismo orden que en C2.
- Para cada integrante se muestra su nombre.
- Debajo se muestra **«Importe a liquidar»** en modo informativo/no editable en este paso.
- Dos campos monetarios editables: **Efectivo** y **Transferencia**.
- El botón global **«Siguiente»** lleva a C4 tras completar los integrantes requeridos.

**Comportamiento:**

- **Importe a liquidar (decisión cerrada):** `base + comisión + propina`.
- `Total pagado = efectivo + transferencia`.
- `Diferencia de pago = importe a liquidar − total pagado`.
- **Diferencia de pago (decisión cerrada):** si `total pagado ≠ importe a liquidar`, **se impide confirmar** (mismo criterio que el módulo de comisiones actual: los medios deben cuadrar exactamente). La diferencia se muestra como control, no genera egreso, deuda ni movimiento.
- Los valores ingresados registran desembolsos declarados, no ordenan pagos reales.

### C4. Ingresos adicionales

**Propósito:** registrar ingresos de la jornada **que no fueron registrados en las secciones anteriores**, para evitar doble carga.

**Estructura:**

1. Encabezado «Ingresos».
2. Primera fila de carga con dos campos: **Monto** y **Concepto**.
3. Acción **«+»** para añadir tantas filas como sean necesarias, cada una con los mismos campos.
4. Posibilidad de eliminar o corregir una fila antes de confirmar.
5. Botón **«Siguiente»** para ir a C5.

**Comportamiento:**

- Cada fila es un movimiento independiente con importe positivo y descripción de concepto.
- No se exige crear movimientos si no hubo ingresos adicionales.
- No se cargan aquí cobros ya incluidos en servicios, productos u otro componente del cierre.
- Las filas incompletas no se guardan como movimientos confirmados; se señalan para corregir o descartar.

### C5. Egresos

**Propósito:** registrar los egresos de la jornada.

**Estructura y comportamiento:** idénticos a C4, cambiando el encabezado por **«Egresos»** y el significado del importe.

- **Alcance (decisión cerrada):** egreso es **todo lo que egresó que no sea un pago a integrante**. Los pagos a integrantes ya se declaran en C3 y **no** se repiten aquí.
- Cada fila contiene **Monto** y **Concepto**.
- La acción «+» agrega nuevos movimientos; se permite corregir o eliminar filas antes de confirmar.
- El paso puede quedar vacío si no hubo egresos.
- Registrar el egreso **no genera un asiento contable**.

### C6. Resumen y confirmación

**Propósito:** permitir una revisión integral antes de guardar la versión confirmada.

**Orden de lectura:**

1. Fecha operativa.
2. Sección **«Servicios»** con la información registrada o su estado, si aplica.
3. Sección **«Productos»** con la información registrada o su estado, si aplica.
4. Sección **«Registro y pago por integrante»**. Para cada integrante: nombre, categorías, base, comisión, propina, porcentaje observado, respuesta sobre coincidencia y motivo cuando corresponda; importe a liquidar, efectivo y transferencia.
5. Sección **«Ingresos»**, con filas y total de ingresos adicionales.
6. Sección **«Egresos»**, con filas y total de egresos.
7. Acción primaria **«Confirmar»**.

**Comportamiento:**

- El resumen permite identificar datos omitidos o discrepancias antes de confirmar.
- Debe ser posible volver al paso relevante, editarlo y regresar al resumen sin perder lo demás.
- Confirmar guarda una versión identificable, con fecha/hora efectiva y persona que efectuó la confirmación.
- El cierre pasa a estado **Confirmado**, pero no «Corroborado» ni «Contabilizado».
- Los importes provenientes de distintas naturalezas (cantidad, base, comisión, efectivo, medios de cobro y movimientos adicionales) **no deben sumarse indiscriminadamente**.
- **Bloqueo por diferencia de pago:** si algún integrante tiene diferencia de pago, no se puede confirmar (§6 C3).

---

## 7. Correcciones y trazabilidad

**Requisito confirmado:** un cierre **y un arqueo** confirmados se pueden corregir.

- El registro posee identidad estable aunque cambien sus valores.
- Cada corrección debe permitir identificar **valor anterior, valor nuevo, autor, fecha/hora y motivo del cambio**.
- El estado vigente muestra la última versión confirmada; versiones anteriores siguen disponibles para auditoría.
- La corrección no debe modificar silenciosamente otras declaraciones relacionadas ni reescribir historiales.
- Si un cambio afecta a un total derivado, se recalcula el total de la versión vigente conservando los valores históricos previos.
- La aplicación debe evitar doble confirmación por múltiples pulsaciones y notificar si una versión fue modificada por otro usuario antes de guardar la edición.
- La mecánica visual concreta de la edición puede reutilizar los pasos C1–C6 precargados; no se requiere otro asistente.
- La corrección es la vía para enmendar errores del cierre (no se crea un segundo cierre, §6).
- La trazabilidad usa el **historial de cambios propio de la evidencia** (autónomo, §1.3); no escribe en `audit_events` del sistema contable.

---

## 8. Reglas de interacción y adaptación de pantalla

**Los wireframes representan secuencia, jerarquía y utilidad, no estética final.** Esta spec no impone colores, tipografías, ancho de columnas, navegación lateral ni diseño visual definitivo.

- **Mobile-first:** cada paso debe poder operarse cómodamente en una pantalla angosta, con lectura vertical, campos etiquetados y botones de acción claros.
- **Uso frecuente en escritorio:** aprovechar el ancho disponible sin cambiar el orden lógico de trabajo; evitar una reproducción rígida de seis pantallas angostas colocadas lado a lado.
- **Un contexto principal por paso:** la persona sabe qué procedimiento, fecha y paso está completando.
- **Progreso visible:** en el cierre, indicar el paso actual sobre seis y permitir volver a pasos anteriores; la navegación hacia adelante respeta las validaciones.
- **Integrantes:** en C2 y C3, permitir recorrer personas sin perder su contexto; la interfaz puede mostrar un integrante principal y una lista de otros pendientes/completos.
- **Carga numérica:** teclado numérico apropiado en móvil; importes con unidad monetaria clara; no introducir formato que dificulte corregir valores.
- **Agregar filas:** en C4 y C5, «+» incorpora una fila completa Monto/Concepto, identificable y editable.
- **Mensajes de validación:** junto al campo relacionado y con una indicación concreta del cambio necesario.
- **Persistencia:** mantener datos al navegar entre pasos, refrescar o retomar un borrador; advertir antes de descartar cambios no guardados.
- **Accesibilidad:** etiquetas legibles, foco y uso mediante teclado, estados seleccionados reconocibles y errores comprensibles sin depender solo del color.
- **Reporte:** A2 y C6 se leen como registros consultables, no como pantallas transitorias.

### 8.1 Filtro de heurísticas de usabilidad (obligatorio)

Cada pantalla debe cumplir las 10 heurísticas de `agents.md`. Mapa de cómo se atienden en esta feature:

| H | Heurística | Cómo se atiende |
|---|---|---|
| H1 | Visibilidad del estado | Estados «Guardando… / Guardado / Error» en Confirmar (A1, C6); feedback de carga. |
| H2 | Mundo real | Lenguaje de negocio: «arqueo», «base», «comisión», «propina», pesos; sin jerga contable. |
| H3 | Control y libertad | Volver atrás entre pasos sin perder datos; «Cancelar/Limpiar» en formularios; corrección post-confirmación (§7). |
| H4 | Consistencia | Mismo patrón de formularios, botones y colores que el resto de la app; términos desambiguados (§2). |
| H5 | Prevención de errores | Validar antes de confirmar; deshabilitar «Confirmar» hasta validar; confirmación en submits de dinero; anti doble-click; bloqueo por diferencia de pago. |
| H6 | Reconocimiento | Labels y placeholders visibles; opciones de categoría y Sí/No explícitas; progreso «paso X/6». |
| H7 | Flexibilidad | Defaults sensatos (fecha = hoy); prellenado al volver; recargar borrador. |
| H8 | Minimalismo | Un contexto principal por paso; solo información necesaria. |
| H9 | Errores accionables | Mensaje junto al campo con qué pasó **y cómo salir** (no solo el problema). |
| H10 | Ayuda | Enlace a ayuda/wiki cuando exista (p. ej. «qué es la base vs comisión»). |

---

## 9. Arquitectura y decisiones técnicas

### 9.1 Principios

- **Módulo de evidencia autónomo:** entidades propias, sin FK a `persons` ni `audit_events` del libro. La autenticación/login y la convención de importes sí se reutilizan.
- **Convención de importes (decisión cerrada):** se reutiliza la misma convención del sistema existente — importes en unidades menores (`bigint`), sin `number` flotante, moneda explícita (ARS desde configuración).
- **Dominio aislado:** cálculos (porcentaje observado, importe a liquidar, total pagado, diferencia) no pueden vivir en componentes visuales; van en funciones puras testeables.
- **Mutaciones por servicio:** crear/confirmar/corregir arqueo o cierre pasa por un servicio con `idempotency_key` (evita doble confirmación por reintento), auditoría propia y errores tipados.
- **Seguridad no solo UI:** permisos de confirmar/corregir protegidos en backend (RLS si toca Supabase), no confiados al frontend.
- **No genera asientos:** ninguna operación de esta feature escribe en el libro ni en `/finanzas`.

### 9.2 Roles (decisión cerrada)

- Se agrega el rol **«Recepción»**: **vista y acceso únicamente** a Arqueo y Cierre de caja (estos dos procedimientos). Sin acceso al resto de `/finanzas`.
- Dirección y Tesorería mantienen acceso pleno. La matriz fina de permisos (quién confirma vs quién corrige) se define en diseño siguiendo el patrón RBAC existente (`roles.ts` / `permissions.ts`), agregando `RECEPCION` con el alcance mínimo descrito.

### 9.3 Ubicación (decisión cerrada)

El módulo vive en un área propia, con entidades autónomas:

```text
src/finanzas/evidencia/
  domain/          # entidades de evidencia + funciones puras (porcentaje, importe a liquidar, total pagado, diferencia)
  application/     # servicios (crear/confirmar/corregir) con idempotency_key y auditoría propia
  repositories/    # persistencia de evidencia
  ui/              # pantallas A1/A2 y C1–C6
```

---

## 10. Datos funcionales mínimos

No se fija un esquema SQL ni una tecnología; se explicitan entidades y relaciones que la implementación debe preservar. **Entidades autónomas**, sin reutilizar las del sistema contable.

| Entidad | Datos mínimos |
|---|---|
| Arqueo | ID, jornada, timestamp, cantidades de servicios/productos, efectivo, billetera, tarjetas, persona que entrega, persona que recibe, autor, versión/estado. |
| Cierre | ID, jornada, categorías habilitadas, estado, autor, timestamp de confirmación, versión. |
| Integrante de cierre | Referencia de cierre, integrante identificado, categorías, base, comisión, propina, resultado de comparación, motivo, porcentaje derivado. |
| Pago declarado | Integrante de cierre, importe a liquidar (base+comisión+propina), efectivo, transferencia, total pagado y diferencia derivados. |
| Ingreso adicional | ID de movimiento, cierre, importe, concepto. |
| Egreso | ID de movimiento, cierre, importe, concepto. |
| Historial de cambios | Registro/versión afectados, dato anterior/nuevo, autor, momento, motivo. |

Los importes monetarios se almacenan en unidades menores, sin pérdida por coma flotante (misma convención del sistema, §9.1). La moneda y formato local provienen de la configuración de la aplicación, no de los ejemplos del wireframe.

---

## 11. Criterios de aceptación

1. Se crea un arqueo con fecha, dos cantidades, tres importes y dos responsables; al confirmar se obtiene un reporte identificado con fecha/hora real.
2. Se pueden consultar dos arqueos distintos realizados en la misma jornada, sin sobrescribir uno con otro.
3. En el cierre se selecciona fecha, categorías y personal activo, y solo esas personas aparecen en los registros individuales.
4. El cierre recorre seis pasos en el orden C1–C6, permite volver, conserva los datos ingresados y no confirma antes del resumen.
5. Base y comisión son editables e independientes; el porcentaje observado se calcula correctamente y maneja base cero sin error.
6. La respuesta de coincidencia con fuente externa es manual. Si es «No», no se puede terminar el registro sin motivo.
7. `Importe a liquidar = base + comisión + propina`. El paso de pagos distingue importe a liquidar de efectivo/transferencia, y **bloquea la confirmación si la diferencia no es cero**.
8. Ingresos y egresos admiten cero o múltiples filas independientes con importe y concepto; agregar y eliminar no altera otras filas. Los pagos a integrantes **no** se registran como egresos.
9. El resumen presenta todos los integrantes y movimientos, incluidas diferencias, antes de confirmar.
10. Una corrección posterior (de cierre **y de arqueo**) conserva la versión anterior, autoría, instante y motivo; el registro vigente refleja el cambio.
11. **Ninguno de los flujos genera asientos contables, escribe en `/finanzas` ni inicia cobros o pagos externos.**
12. Ambos procedimientos pueden completarse desde móvil y escritorio, sin depender de la disposición gráfica de los wireframes.
13. **Un solo cierre por jornada**; un intento de crear un segundo se impide y se redirige a la corrección del existente.
14. El rol **«Recepción»** puede ver y operar Arqueo y Cierre de caja, y **no** puede acceder al resto de `/finanzas`.
15. `npm run typecheck`, `npm run lint` y `npm run build` pasan; los tests de dominio de evidencia corren en verde.

---

## 12. Tests

Riesgo financiero y de integridad de la evidencia exige pruebas de dominio antes de dar por terminada la feature:

- **Porcentaje observado:** `base > 0` calcula `comisión / base × 100`; `base = 0` devuelve «No calculable» sin dividir por cero.
- **Importe a liquidar:** `base + comisión + propina` en unidades menores, sin redondeo flotante.
- **Total pagado y diferencia:** `total = efectivo + transferencia`; `diferencia = a liquidar − total`; la confirmación se bloquea si la diferencia no es cero.
- **Unicidad:** un segundo cierre para la misma jornada se impide (idempotencia/unicidad); se habilita la corrección en su lugar.
- **Confirmación idempotente:** reintento con la misma `idempotency_key` no duplica arqueo/cierre.
- **Corrección con historial:** editar arqueo o cierre conserva versión anterior + autor + momento + motivo; el registro vigente refleja el cambio.
- **Invariantes de resumen:** los importes de distinta naturaleza no se suman indiscriminadamente.
- **Validaciones:** motivo obligatorio ante «No»; categoría mínima en C1; campos incompletos en C4/C5 no se guardan como confirmados.
- **Roles:** `RECEPCION` opera arqueo/cierre y no accede al resto; permisos verificados en backend.

---

## 13. Riesgos

### Producto

| Riesgo | Tratamiento |
|---|---|
| **Doble carga / doble fuente** (evidencia y libro desincronizados) | Naturaleza cerrada: la evidencia **no** escribe el libro; es referencia manual. Documentar en ayuda que el asiento se registra aparte en `/finanzas`. |
| **Confusión de términos** («Cierre», «Comisión» con el libro) | §2 desambigua; UI usa «Cierre de caja», «Comisión declarada», «Integrante». |
| **El arqueo se lea como el cierre contable** | §1.3 y §2: arqueo es traspaso de custodia, independiente de `daily_closings`. |
| **Recepción exceda su alcance** | Rol con acceso mínimo (§9.2) + RLS/permisos en backend. |

### Técnico

| Riesgo | Tratamiento |
|---|---|
| Importes con float | Unidades menores (`bigint`), moneda explícita (§9.1). |
| Doble confirmación por reintento | `idempotency_key` por servicio (§9.1). |
| Permisos solo en UI | Backend/RLS protege confirmar/corregir (§9.1). |
| Auditoría propia se pierda | Historial de cambios autónomo append-only (§7, §10). |
| Alcance creciente hacia contabilidad | §3 excluido explícito; §17 prohíbe ampliar a módulo contable. |

---

## 14. Roadmap incremental

1. **R0 — Fundaciones de evidencia:** entidades + dominio (porcentaje observado, importe a liquidar, total pagado, diferencia) + tests.
2. **R1 — Arqueo:** A1 + A2, confirmación idempotente, reporte consultable y modificación con registro.
3. **R2 — Cierre:** C1–C6, borradores, unicidad por jornada, resumen y confirmación (con bloqueo por diferencia de pago).
4. **R3 — Correcciones y trazabilidad:** edición post-confirmación con historial y autoría (cierre y arqueo).
5. **R4 — Roles y reportes:** rol «Recepción» con alcance mínimo; consulta por fecha e identificador con historial.

---

## 15. Archivos / zonas del repo (esperado)

No se tocan `src/finanzas/domain`, `supabase/migrations` existentes ni `/prode`/landing.

| Zona | Cambio |
|---|---|
| `src/finanzas/evidencia/domain/` | Entidades de evidencia + funciones puras (porcentaje, importe a liquidar, total pagado, diferencia) + tests. |
| `src/finanzas/evidencia/application/` | Servicios de crear/confirmar/corregir con `idempotency_key` y auditoría propia. |
| `src/finanzas/evidencia/repositories/` | Persistencia de evidencia (Supabase si aplica, con RLS propio). |
| `src/finanzas/evidencia/ui/` | Pantallas A1/A2 y C1–C6. |
| `src/finanzas/domain/roles.ts` / `permissions.ts` | Agregar rol `RECEPCION` con alcance mínimo (solo lectura del módulo de evidencia y del patrón RBAC existente). |
| `supabase/migrations/` | Nueva migración de tablas de evidencia (solo si se persiste en Supabase), sin tocar las del libro. |

---

## 16. Definición de terminado (por historia)

- Cumple las reglas de §8.1 (heurísticas) y §9.1 (principios técnicos).
- Importes en unidades menores (misma convención del sistema); sin `number` flotante para dinero.
- Mutaciones monetarias pasan por servicio con `idempotency_key` y auditoría propia.
- Permisos de confirmar/corregir protegidos en backend, no solo UI; rol `RECEPCION` acotado.
- Tests de dominio verdes donde hay riesgo (porcentaje, importe a liquidar, diferencia, unicidad, idempotencia, historial, roles).
- No genera asientos ni escribe en `/finanzas`; no rompe landing, `/prode` ni flujos existentes.

---

## 17. Decisiones cerradas

Todas las decisiones funcionales de esta feature están **cerradas**:

| # | Decisión | Resolución |
|---|---|---|
| 1 | Naturaleza | Evidencia operativa **pre-contable**; **no genera asientos**. |
| 2 | Relación con `/finanzas` | **Referencia manual**: la evidencia queda consultable; los asientos se registran aparte como hoy. Sin integración automática. |
| 3 | Modelo de datos | **Autónomo**: entidades propias; no reutiliza `persons` ni `audit_events`. Reutiliza login y convención de importes. |
| 4 | Arqueo vs cierre contable | **Independientes**: el arqueo es traspaso de custodia; no alimenta `realBalance`. |
| 5 | Obligatoriedad en arqueo | Un medio sin movimiento puede quedar en **0**; no se bloquea la confirmación. |
| 6 | Categorías en C2 | `base/comisión/propina` son **totales conjuntos** por integrante (no desglosados por categoría). |
| 7 | Importe a liquidar | `base + comisión + propina`. |
| 8 | Diferencia de pago | Si `total pagado ≠ importe a liquidar`, **impide confirmar** (igual que el módulo de comisiones). |
| 9 | Fuente de referencia | Comparación **manual** (sin integración automática). |
| 10 | Unicidad del cierre | **Un cierre por jornada**; ante error, se corrige (no se crea otro). |
| 11 | Correcciones de arqueos | **Sí**, con registro de la modificación (versión anterior, autor, momento, motivo). |
| 12 | Roles | Nuevo rol **«Recepción»**: vista y acceso únicamente a Arqueo y Cierre de caja. |
| 13 | Pagos vs egresos | **Egreso = todo lo que egresó que no sea pago a integrante** (los pagos van en C3). |
| 14 | Alcance del reporte | Por ahora **solo vista** + acceso al historial de reportes (sin impresión/descarga/exportación). |
| 15 | Ubicación del módulo | `src/finanzas/evidencia/` (confirmada). |
| 16 | Convención de importes | **La misma** del sistema (unidades menores, sin float). |

**Límite firme:** ninguna decisión habilita a generar asientos, a escribir en `/finanzas` ni a incorporar un módulo contable. La feature queda acotada a evidencia operativa pre-contable.
