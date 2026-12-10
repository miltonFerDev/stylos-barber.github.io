# Especificación funcional — Arqueo y cierre de caja

**Versión:** 1.0 · **Estado:** propuesta para revisión funcional  
**Tipo:** Feature de aplicación de finanzas operativas  
**Diseño:** Mobile-first, utilizable habitualmente en escritorio  
**Referencia visual:** esta especificación es autosuficiente; no requiere consultar wireframes.

## 1. Objetivo

Incorporar dos procedimientos de captura de información operativa:

1. **Arqueo de caja:** registrar un conteo realizado en un momento determinado, junto con la identificación de quienes entregan y reciben su responsabilidad.
2. **Cierre de caja:** registrar la actividad de una jornada mediante un flujo guiado que incluye personal activo, importes declarados, comparación con una fuente externa, pagos, ingresos adicionales, egresos y revisión final.

Ambos procedimientos priorizan una carga rápida, clara y verificable. **No generan asientos contables** ni constituyen un libro de contabilidad. Sus registros se utilizan como evidencia operativa para comprobaciones y tratamientos posteriores, fuera del alcance de esta feature.

## 2. Terminología y principios

- **Jornada:** fecha operativa a la que se atribuyen los datos. Puede diferir de la fecha/hora técnica de registro.
- **Arqueo:** observación puntual de cantidades e importes al momento de contar.
- **Cierre:** declaración consolidada de una jornada, completada mediante seis pasos.
- **Integrante:** persona del equipo seleccionable para registro y liquidación. El nombre concreto del rol es configurable y no afecta a las reglas.
- **Base:** importe declarado manualmente para calcular o justificar una comisión.
- **Comisión:** importe declarado manualmente; no es sustituido automáticamente por un porcentaje configurado.
- **Porcentaje observado:** `comisión / base × 100`; resultado informativo, no juicio sobre si el importe corresponde.
- **Fuente de referencia:** sistema contra el que una persona compara manualmente su registro.
- **Importe a liquidar:** valor mostrado en el paso de pagos, cuya composición exacta debe definirse antes de implementar el cálculo.
- **Confirmado:** captura completada por quien carga; **no equivale a verificado ni contabilizado**.

Reglas transversales: conservar importes originales, no interpretar diferencias automáticamente como errores, distinguir cantidades de dinero, registrar autoría y cambios, no duplicar importes en los totales y evitar que una edición posterior elimine el dato previamente confirmado.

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
- Consulta de registros por fecha e identificador, con datos de autoría y modificaciones.

### Excluido

- Generación de asientos, plan de cuentas, devengamientos o conciliación contable automática.
- Cálculo obligatorio de comisiones mediante reglas de porcentajes predeterminadas.
- Integración automática con la fuente de referencia; la comparación de esta versión es manual.
- Integración bancaria, lectura automática de terminales de tarjeta o saldo de billeteras.
- Cobros, transferencias o desembolsos reales iniciados desde la aplicación.
- Predicciones, conclusiones automáticas, sanciones o recomendaciones operativas.
- Diseño visual final, marca, colores, tipografías, tamaños rígidos o elección de componentes técnicos.

## 4. Mapa de navegación

Hay **dos accesos independientes** dentro de la aplicación:

```text
Finanzas operativas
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

## 5. Flujo A — Arqueo de caja

### A1. Formulario de arqueo

**Propósito:** registrar cantidades e importes efectivamente observados en un instante.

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
- Si hay valores no ingresados, no se deben convertir silenciosamente en cero. La política exacta de campos obligatorios se define en §11.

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

Una modificación autorizada sobre datos confirmados, si se habilita para arqueos, debe conservar versión anterior, autor, momento y motivo (misma regla de integridad del cierre).

## 6. Flujo C — Cierre de caja

El cierre es un **asistente secuencial de seis pasos**, de una jornada específica. Avanza con «Siguiente» y finaliza únicamente con «Confirmar» en C6. Volver a pasos previos no debe borrar datos válidos ya ingresados. El cierre puede guardarse como borrador y retomarse.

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

- Se permite seleccionar una, ambas o las categorías admitidas por el negocio. El requisito de seleccionar al menos una categoría se considera validación de v1.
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
- La declaración «Sí/No» responde a una comparación **manual** con una fuente externa. No presupone conexión API.
- Cuando se responde «No», el motivo es obligatorio antes de terminar el paso. El motivo se conserva unido al integrante, jornada y valores declarados.
- Si se modifica la respuesta de «No» a «Sí», se debe evitar que un motivo anterior desaparezca sin traza; la versión confirmada conserva lo que fue declarado.
- El valor y la fuente de referencia son conceptos distintos: **no se sustituye el importe declarado por el de esa fuente**.
- El wireframe representa **un conjunto Base/Comisión/Propina por integrante**, aunque puedan marcarse dos categorías. No define un desglose monetario independiente por categoría. Este punto está pendiente de decisión funcional (§11).

### C3. Pago por integrante

**Propósito:** registrar el pago declarado a cada persona y discriminar sus medios.

**Estructura:**

- Se recorren los **mismos integrantes**, en el mismo orden que en C2.
- Para cada integrante se muestra su nombre.
- Debajo se muestra **«Importe a liquidar»** en modo informativo/no editable en este paso.
- Dos campos monetarios editables: **Efectivo** y **Transferencia**.
- El botón global **«Siguiente»** lleva a C4 tras completar los integrantes requeridos.

**Comportamiento:**

- El importe a liquidar proviene del registro anterior conforme a la regla de composición aprobada. **La fórmula exacta sigue pendiente**; no fijar silenciosamente que incluye o excluye propinas.
- `Total pagado = efectivo + transferencia`.
- `Diferencia de pago = importe a liquidar − total pagado`.
- La diferencia puede mostrarse como información de control, pero **no genera automáticamente un egreso, deuda, transferencia ni movimiento contable**.
- Los valores ingresados registran desembolsos declarados, no ordenan pagos reales.
- Si los importes no coinciden, la persona debe poder identificarlo al revisar el cierre. La política de bloqueo o aceptación con advertencia está pendiente (§11).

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

- Cada fila contiene **Monto** y **Concepto**.
- La acción «+» agrega nuevos movimientos; se permite corregir o eliminar filas antes de confirmar.
- El paso puede quedar vacío si no hubo egresos.
- Registrar el egreso **no genera un asiento contable**.
- El alcance de «cualquier egreso del día» exige evitar duplicar pagos a integrantes ya declarados en C3; la eventual relación entre ambos registros se resuelve sin sumar dos veces el mismo desembolso.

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

## 7. Correcciones y trazabilidad

**Requisito confirmado:** un cierre confirmado se puede corregir.

- El registro posee identidad estable aunque cambien sus valores.
- Cada corrección debe permitir identificar **valor anterior, valor nuevo, autor, fecha/hora y motivo del cambio**.
- El estado vigente muestra la última versión confirmada; versiones anteriores siguen disponibles para auditoría.
- La corrección no debe modificar silenciosamente otras declaraciones relacionadas ni reescribir historiales.
- Si un cambio afecta a un total derivado, se recalcula el total de la versión vigente conservando los valores históricos previos.
- La aplicación debe evitar doble confirmación por múltiples pulsaciones y notificar si una versión fue modificada por otro usuario antes de guardar la edición.
- La mecánica visual concreta de la edición puede reutilizar los pasos C1–C6 precargados; no se requiere otro asistente.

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

## 9. Datos funcionales mínimos

No se fija un esquema SQL ni una tecnología; se explicitan entidades y relaciones que la implementación debe preservar.

| Entidad | Datos mínimos |
|---|---|
| Arqueo | ID, jornada, timestamp, cantidades de servicios/productos, efectivo, billetera, tarjetas, persona que entrega, persona que recibe, autor, versión/estado. |
| Cierre | ID, jornada, categorías habilitadas, estado, autor, timestamp de confirmación, versión. |
| Integrante de cierre | Referencia de cierre, integrante identificado, categorías, base, comisión, propina, resultado de comparación, motivo, porcentaje derivado. |
| Pago declarado | Integrante de cierre, importe a liquidar, efectivo, transferencia, total pagado y diferencia derivados. |
| Ingreso adicional | ID de movimiento, cierre, importe, concepto. |
| Egreso | ID de movimiento, cierre, importe, concepto. |
| Historial de cambios | Registro/versión afectados, dato anterior/nuevo, autor, momento, motivo. |

Los importes monetarios deben almacenarse sin pérdida por errores de coma flotante. La moneda y formato local provienen de la configuración de la aplicación, no de los ejemplos del wireframe.

## 10. Criterios de aceptación

1. Se crea un arqueo con fecha, dos cantidades, tres importes y dos responsables; al confirmar se obtiene un reporte identificado con fecha/hora real.
2. Se pueden consultar dos arqueos distintos realizados en la misma jornada, sin sobrescribir uno con otro.
3. En el cierre se selecciona fecha, categorías y personal activo, y solo esas personas aparecen en los registros individuales.
4. El cierre recorre seis pasos en el orden C1–C6, permite volver, conserva los datos ingresados y no confirma antes del resumen.
5. Base y comisión son editables e independientes; el porcentaje observado se calcula correctamente y maneja base cero sin error.
6. La respuesta de coincidencia con fuente externa es manual. Si es «No», no se puede terminar el registro sin motivo.
7. El paso de pagos distingue importe a liquidar de efectivo/transferencia efectivamente declarados, mostrando la suma pagada y su diferencia cuando se habilite.
8. Ingresos y egresos admiten cero o múltiples filas independientes con importe y concepto; agregar y eliminar no altera otras filas.
9. El resumen presenta todos los integrantes y movimientos, incluidas diferencias, antes de confirmar.
10. Una corrección posterior conserva la versión anterior, autoría, instante y motivo; el registro vigente refleja el cambio.
11. Ninguno de los flujos crea asientos contables ni inicia cobros o pagos externos.
12. Ambos procedimientos pueden completarse desde móvil y escritorio, sin depender de la disposición gráfica de los wireframes.

## 11. Decisiones funcionales pendientes (no inferir ni implementar silenciosamente)

Estas cuestiones **no están determinadas por los wireframes ni por las reglas confirmadas** y deben resolverse antes de una implementación definitiva de los puntos afectados:

1. **Obligatoriedad en arqueo:** si las cantidades/importes vacíos deben bloquear confirmación o si se permiten registros parciales explícitamente identificados; nunca tratar vacío como cero sin consentimiento.
2. **Relación de categorías en C2:** cuando un integrante tiene «Servicios» y «Productos» seleccionados, si base/comisión/propina son totales conjuntos o deben registrarse por categoría. El dibujo muestra un único trío de importes.
3. **Importe a liquidar:** composición exacta y tratamiento de propinas y posibles ajustes. No derivar una fórmula por suposición.
4. **Diferencia de pago:** si un total pagado distinto del importe a liquidar se admite con advertencia, requiere explicación o impide confirmar.
5. **Fuente de referencia:** nombre visible configurable y si la comparación es por base, por comisión o por ambos. En la v1 la declaración es manual.
6. **Unicidad del cierre:** cantidad de cierres permitidos por jornada y mecanismo para evitar duplicados accidentales, sin confundir una corrección con un nuevo cierre.
7. **Correcciones de arqueos:** quiénes pueden corregirlos, bajo qué condiciones y si requieren el mismo procedimiento de revisión del cierre.
8. **Roles:** quién puede crear, confirmar, consultar o modificar un registro y si confirmar/comprobar son permisos separados.
9. **Pagos frente a egresos:** definición operativa para que los pagos a integrantes no sean incorporados nuevamente como egresos y produzcan doble conteo.
10. **Alcance del reporte:** si además de consulta en la app se necesita impresión, descarga, envío o exportación, y en qué formato.

Estas decisiones no autorizan a incorporar un módulo contable ni a ampliar el alcance de la feature.
