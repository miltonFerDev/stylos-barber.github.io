# Diseño técnico — Arqueo y cierre de caja (módulo de evidencia)

> Fase: **diseño / plan** (no construcción). Convierte la spec funcional en una arquitectura implementable.
> Referencia funcional: `docs/specs/spec-arqueo-cierre-caja-v2.md` (decisiones cerradas).
> **No se toca `src/` ni `supabase/` en esta fase**; este documento es el "plan" que habilita la fase Apply.

---

## 1. Resumen de decisiones que condicionan el diseño

| # | Decisión | Impacto en código |
|---|---|---|
| 1 | Evidencia pre-contable, **sin asientos** | El módulo **no** depende de `journal-service`, `account-movements`, `periods` ni `masters`. |
| 2 | Referencia manual con `/finanzas` | Sin integración automática; no hay lectura/escritura cruzada de datos. |
| 3 | **Modelo autónomo** | Entidades propias; **no** reusa `persons` ni `audit_events`. Reusa login, `Money`, `Result`, `CommandContext`, `UserId`. |
| 4 | Arqueo independiente del cierre contable | No toca `closings.ts`. |
| 5–16 | (ver spec v2 §17) | Reglas de dominio detalladas en §4–§6 de este documento. |

---

## 2. Arquitectura de capas

El módulo vive dentro de la mini-app de finanzas pero con **dependencias solo hacia la infraestructura compartida** (`domain/types`, `domain/money`, `domain/errors`, `domain/permissions`, `domain/roles`, `presentation/*`), nunca hacia el dominio contable (`journal`, `account-movements`, `periods`, `masters`, `persons`, `audit`).

```text
src/finanzas/
  domain/                    # infra compartida (intocada salvo types.ts/roles.ts/errors.ts)
    types.ts                 # + 'RECEPCION' en RoleCode; + códigos de error de evidencia
    money.ts, errors.ts, permissions.ts, roles.ts, closings.ts (minorToMoney)
  evidencia/                 # ← módulo autónomo
    domain/
      integrantes.ts         # Integrante
      arqueos.ts             # Arqueo + validaciones puras
      cierres.ts             # Cierre, IntegranteCierre, Movimiento + funciones puras (%, a liquidar, total pagado, diferencia)
      historial.ts           # HistorialCambio (trazabilidad propia)
      permissions.ts         # EvidencePermissionAction + EVIDENCE_RBAC_MATRIX
      errors.ts              # catálogo de errores de evidencia
    application/
      arqueos-service.ts     # confirmar / corregir / consultar
      cierres-service.ts     # guardarBorrador / confirmar / corregir / consultar
    repositories/
      evidencia-repositories.ts   # interfaces
      supabase-evidencia-repositories.ts + mapping-evidencia.ts
    ui/
      Arqueo.tsx, ArqueoReporte.tsx, CierreCaja.tsx, ResumenCierre.tsx, ...
  presentation/
    evidencia.ts             # handlers
  ui/
    FinanzasShell.tsx / FinanzasNav.tsx   # + vistas 'arqueo' / 'cierre-caja' + nav por rol
```

Regla de dependencia: `evidencia/*` puede importar de `../domain` (infra) y de `../presentation`, pero **nunca** de `../application` de contabilidad ni de `../domain` de entidades contables.

---

## 3. Modelo de dominio (entidades autónomas)

Reutiliza de infra: `Money`, `Currency`, `UserId`, `CommandContext`, `Result`, `DomainError`, `RoleCode`.

### 3.1 Integrante (`evidencia/domain/integrantes.ts`)

```ts
export type Integrante = {
  id: string;
  displayName: string;
  active: boolean;
  createdAt: string;
  createdBy: UserId;
};
```

- Catálogo autónomo del equipo (barberos). Se **siembra** con los 4 barberos existentes (Ezequiel/Aaron/Elias/Pedro) + se permite el alta manual de «Otro» en C1/A1.
- La administración (CRUD) de integrantes queda como **pendiente menor** (se resuelve con seed + alta puntual «Otro» en v1).

### 3.2 Arqueo (`evidencia/domain/arqueos.ts`)

```ts
export type ArqueoStatus = 'CONFIRMADO';

export type Arqueo = {
  id: string;
  jornada: string;               // 'YYYY-MM-DD'
  servicios: number;             // cantidad entera >= 0
  productos: number;             // cantidad entera >= 0
  efectivo: Money;
  billetera: Money;
  tarjetas: Money;
  entregaIntegranteId: string;
  recibeIntegranteId: string;
  status: ArqueoStatus;
  version: number;
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
};
```

- Puede haber **múltiples arqueos por jornada**.
- Campos monetarios pueden quedar en `0` (decisión #5). No hay bloqueo por vacío.
- No se reusa `daily_closings`; no alimenta `realBalance`.

### 3.3 Cierre (`evidencia/domain/cierres.ts`)

```ts
export type CierreStatus = 'BORRADOR' | 'CONFIRMADO';

export type Cierre = {
  id: string;
  jornada: string;
  categorias: { servicios: boolean; productos: boolean };
  status: CierreStatus;
  version: number;
  idempotencyKey: string;
  createdBy: UserId;
  createdAt: string;
  confirmedAt: string | null;
};

export type IntegranteCierre = {
  id: string;
  cierreId: string;
  integranteId: string;
  categorias: { servicios: boolean; productos: boolean };
  base: Money;
  comision: Money;
  propina: Money;
  coincide: boolean | null;        // null = sin responder
  motivo: string | null;
  efectivo: Money;
  transferencia: Money;
};

export type MovimientoTipo = 'INGRESO' | 'EGRESO';

export type Movimiento = {
  id: string;
  cierreId: string;
  tipo: MovimientoTipo;
  monto: Money;
  concepto: string;
};
```

Notas de diseño (desviaciones menores justificadas frente a spec v2 §10):

- **Pago declarado embebido en `IntegranteCierre`** (1:1, evita una tabla 1:1 innecesaria). Los valores derivados (`importe a liquidar`, `total pagado`, `diferencia`) se calculan, **no se persisten** (coherente con "no guardar totales manuales").
- **`Movimiento` unificado** con `tipo INGRESO|EGRESO` (C4 y C5 comparten estructura; una tabla con discriminador es más simple que dos).

### 3.4 Historial de cambios (`evidencia/domain/historial.ts`)

```ts
export type RegistroTipo = 'ARQUEO' | 'CIERRE';

export type HistorialCambio = {
  id: string;
  registroTipo: RegistroTipo;
  registroId: string;
  version: number;
  valorAnterior: unknown;   // snapshot JSON del estado anterior
  valorNuevo: unknown;      // snapshot JSON del estado nuevo
  autor: UserId;
  momento: string;
  motivo: string;
};
```

- Append-only. Satisface §7: identifica valor anterior/nuevo, autor, fecha/hora y motivo.
- Autónomo: **no** escribe en `audit_events`.

---

## 4. Funciones puras (dominio, testeables)

En `evidencia/domain/cierres.ts` (importan `toMinor`/`minorToMoney` de infra):

```ts
// Porcentaje observado (informativo). null = "No calculable".
export function porcentajeObservado(base: Money, comision: Money): number | null {
  const b = toMinor(base);
  if (b <= 0n) return null;
  return Number(toMinor(comision)) / Number(b) * 100;
}

// Importe a liquidar = base + comisión + propina (decisión #7).
export function importeALiquidar(i: IntegranteCierre): bigint {
  return toMinor(i.base) + toMinor(i.comision) + toMinor(i.propina);
}

// Total pagado = efectivo + transferencia.
export function totalPagado(i: IntegranteCierre): bigint {
  return toMinor(i.efectivo) + toMinor(i.transferencia);
}

// Diferencia = a liquidar − total pagado.
export function diferenciaPago(i: IntegranteCierre): bigint {
  return importeALiquidar(i) - totalPagado(i);
}
```

Invariante de confirmación (decisión #8): el cierre **solo se confirma si** `diferenciaPago === 0n` para **todos** los integrantes.

---

## 5. Servicios de aplicación

Siguen el patrón existente (`class XService` con `dependencies`, `authorize`, `createId`, `domainError`, retorno `Result<T>`). **Sin** dependencias de `journal`, `periods`, `masters`, `movements`.

### 5.1 `ArqueosService`

```ts
export type ConfirmarArqueoCommand = {
  jornada: string;
  servicios: number;
  productos: number;
  efectivo: Money;
  billetera: Money;
  tarjetas: Money;
  entregaIntegranteId: string;
  recibeIntegranteId: string;
};

export type CorregirArqueoCommand = ConfirmarArqueoCommand & {
  arqueoId: string;
  motivo: string;
};

export class ArqueosService {
  confirmar(ctx, cmd): Promise<Result<Arqueo>>;
  corregir(ctx, cmd): Promise<Result<Arqueo>>;
  findByJornada(jornada: string): Promise<Arqueo[]>;
  findById(id: string): Promise<Arqueo | null>;
}
```

Reglas de `confirmar`:

1. `authorize(ctx, 'CONFIRM_ARQUEO')`.
2. Dedupe por `idempotencyKey` (retry no duplica).
3. Validar: `servicios/productos >= 0` y enteros; `jornada` válida; integrantes `entrega`/`recibe` existentes y activos; importes no negativos (vacío ≡ 0).
4. Guardar `Arqueo` `CONFIRMADO`, `version=1`.
5. Registrar `HistorialCambio` (creación, sin valor anterior).

Reglas de `corregir`:

1. `authorize(ctx, 'CORREGIR_ARQUEO')`.
2. **Guard de propiedad:** si el actor es `RECEPCION` (sin `DIRECCION`/`TESORERIA`), solo puede corregir si `arqueo.createdBy === ctx.actorUserId`; si no, `PERMISSION_DENIED`.
3. `motivo` obligatorio (`MISSING_REASON`).
4. Arqueo existente (`ARQUEO_NOT_FOUND`).
5. Nuevo `version = anterior + 1`; preservar el anterior en `HistorialCambio` (snapshot).
6. El estado vigente muestra la última versión; las anteriores quedan en historial.

### 5.2 `CierresService`

```ts
export type GuardarCierreCommand = {
  jornada: string;
  categorias: { servicios: boolean; productos: boolean };
  integrantes: Array<{
    integranteId: string;
    categorias: { servicios: boolean; productos: boolean };
    base: Money; comision: Money; propina: Money;
    coincide: boolean | null; motivo: string | null;
    efectivo: Money; transferencia: Money;
  }>;
  movimientos: Array<{ tipo: MovimientoTipo; monto: Money; concepto: string }>;
};

export type ConfirmarCierreCommand = GuardarCierreCommand;
export type CorregirCierreCommand = GuardarCierreCommand & { cierreId: string; motivo: string };

export class CierresService {
  guardarBorrador(ctx, cmd): Promise<Result<Cierre>>;
  confirmar(ctx, cmd): Promise<Result<Cierre>>;
  corregir(ctx, cmd): Promise<Result<Cierre>>;
  findByJornada(jornada: string): Promise<Cierre | null>;
  findById(id: string): Promise<Cierre | null>;
}
```

Reglas de `guardarBorrador`:

- `authorize(ctx, 'CONFIRM_CIERRE')`.
- Upsert por jornada (un borrador por jornada); persiste `BORRADOR` + integrantes + movimientos.

Reglas de `confirmar` (decisión #10: **un cierre por jornada**):

1. `authorize(ctx, 'CONFIRM_CIERRE')`.
2. Dedupe por `idempotencyKey`.
3. Si ya existe un cierre `CONFIRMADO` para la jornada → `CIERRE_DUPLICADO` (redirigir a corrección).
4. Al menos una categoría (`CATEGORIA_REQUERIDA`).
5. Al menos un integrante con sus tres importes; `coincide === false` ⇒ `motivo` obligatorio (`MOTIVO_REQUERIDO`).
6. **Invariante de pago:** para todo integrante `diferenciaPago === 0n`, si no → `DIFERENCIA_PAGO` (decisión #8, bloquea).
7. Guardar `CONFIRMADO`, `confirmedAt`, `version=1`; registrar historial.

Reglas de `corregir`:

1. `authorize(ctx, 'CORREGIR_CIERRE')`.
2. **Guard de propiedad:** si el actor es `RECEPCION` (sin `DIRECCION`/`TESORERIA`), solo puede corregir si `cierre.createdBy === ctx.actorUserId`; si no, `PERMISSION_DENIED`.
3. `motivo` obligatorio; cierre existente `CONFIRMADO`.
4. Nueva versión; snapshot anterior en `HistorialCambio`.
5. Revalida las mismas invariantes que `confirmar` (categoría, motivo, diferencia = 0).

---

## 6. Permisos y rol «Recepción»

### 6.1 Cambios en infra compartida

- `domain/types.ts`: agregar `'RECEPCION'` a `RoleCode`.
- `domain/roles.ts`: **no** agregar a `FINANCE_ROLE_CODES` (Recepción no es rol de finanzas). Opcional: exportar `EVIDENCE_ROLE_CODES = ['DIRECCION','TESORERIA','RECEPCION']`.
- `domain/errors.ts` + `domain/types.ts` (`DomainErrorCode`): agregar códigos de evidencia (ver §6.3).
- Catálogo de roles en DB (seed): agregar fila `RECEPCION`.

### 6.2 Matriz de permisos de evidencia (`evidencia/domain/permissions.ts`)

```ts
export type EvidencePermissionAction =
  | 'VIEW_EVIDENCIA'
  | 'CONFIRM_ARQUEO'
  | 'CORREGIR_ARQUEO'
  | 'CONFIRM_CIERRE'
  | 'CORREGIR_CIERRE';

export const EVIDENCE_RBAC_MATRIX: Record<EvidencePermissionAction, readonly RoleCode[]> = {
  VIEW_EVIDENCIA:  ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CONFIRM_ARQUEO: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CORREGIR_ARQUEO: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CONFIRM_CIERRE: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
  CORREGIR_CIERRE: ['DIRECCION', 'TESORERIA', 'RECEPCION'],
};
```

- Se reutiliza `PermissionService`/`Authorizer` para resolver roles; el autorizador de evidencia consulta la matriz propia (no la financiera).
- **Regla de alcance de corrección (decisión cerrada #8):** Recepción **puede corregir**, pero **únicamente los registros que ella creó** (`createdBy === actorUserId`). Dirección/Tesorería corrigen cualquiera. El guard de propiedad se aplica en el servicio `corregir` (ver §5), no solo en la matriz.
- Recepción **no** aparece en `RBAC_MATRIX` financiera ⇒ no accede a `/finanzas`.

### 6.3 Errores de evidencia (nuevos `DomainErrorCode`)

| Código | Origen | Recuperable |
|---|---|---|
| `ARQUEO_NOT_FOUND` | corrección/consulta | no |
| `CIERRE_NOT_FOUND` | corrección/consulta | no |
| `CIERRE_DUPLICADO` | confirmar (un cierre por jornada) | sí |
| `CATEGORIA_REQUERIDA` | confirmar | sí |
| `MOTIVO_REQUERIDO` | coincide=false sin motivo | sí |
| `DIFERENCIA_PAGO` | total pagado ≠ a liquidar | sí |
| `INTEGRANTE_NOT_FOUND` | referencia a integrante inexistente | sí |

---

## 7. Persistencia (Supabase) y RLS

Nueva migración `046_evidencia.sql` (autónoma; **no** toca tablas contables).

Tablas (moneda única ARS por tabla, `numeric(18,2)`; PK UUID; `idempotency_key` UNIQUE donde aplica):

| Tabla | Columnas clave |
|---|---|
| `evidencia_integrantes` | id, display_name, active, created_at, created_by |
| `evidencia_arqueos` | id, jornada, servicios int, productos int, efectivo numeric, billetera numeric, tarjetas numeric, entrega_integrante_id FK, recibe_integrante_id FK, status, version int, idempotency_key, created_by, created_at |
| `evidencia_cierres` | id, jornada, categorias jsonb, status, version int, idempotency_key, created_by, created_at, confirmed_at |
| `evidencia_cierre_integrantes` | id, cierre_id FK, integrante_id FK, categorias jsonb, base numeric, comision numeric, propina numeric, coincide bool, motivo text, efectivo numeric, transferencia numeric |
| `evidencia_movimientos` | id, cierre_id FK, tipo text, monto numeric, concepto text |
| `evidencia_historial` | id, registro_tipo text, registro_id, version int, valor_anterior jsonb, valor_nuevo jsonb, autor, momento, motivo |

RLS (mismo enfoque de la app: la seguridad vive en DB, no en UI):

- SELECT/INSERT/UPDATE habilitados solo para usuarios con rol de evidencia (`DIRECCION`/`TESORERIA`/`RECEPCION`) mediante helper SQL `has_evidence_role()` (análogo a `is_admin()`), resolviendo roles desde el catálogo de roles + `user_roles`.
- `evidencia_historial`: append-only (solo INSERT + SELECT; sin UPDATE/DELETE).
- Recepción queda excluido de las policies financieras existentes (no se agregan grants nuevos a finanzas).

---

## 8. Presentación (handlers) y API

`presentation/evidencia.ts` sigue el patrón de `presentation/comisiones.ts`:

- `resolveActor` + `commandContext` + `json`.
- Endpoints serverless nuevos (en `src/pages/api/finanzas/` o `src/pages/api/evidencia/`):
  - `GET  evidencia/arqueos?jornada=` → lista arqueos.
  - `POST evidencia/arqueos` → `confirmar` (201).
  - `PUT  evidencia/arqueos/:id` → `corregir` (200).
  - `GET  evidencia/cierres?jornada=` → borrador/confirmado del día.
  - `POST evidencia/cierres` → `guardarBorrador`/`confirmar` (según flag `confirm`).
  - `PUT  evidencia/cierres/:id` → `corregir` (200).
  - `GET  evidencia/historial?registro=` → historial de cambios.
  - `GET  evidencia/integrantes` → catálogo (para C1/A1).

- `container.ts`: agregar `arqueos`/`cierres` al `FinanzasContainer` cableando repos de evidencia.

---

## 9. UI

### 9.1 Pantallas (`evidencia/ui/`)

- `Arqueo.tsx` (A1): formulario de conteo + entrega/recibe + Confirmar.
- `ArqueoReporte.tsx` (A2): reporte consultable.
- `CierreCaja.tsx` (C1–C6): asistente de 6 pasos con borrador, progreso «X/6», validación por paso.
- `ResumenCierre.tsx` (C6): resumen + Confirmar (bloquea con diferencia ≠ 0).
- Reusar primitivas/estilos del shell (`inputClass`, colores `fin*`, `field()`), sin lógica de dominio en componentes (todo vía servicio).

### 9.2 Integración con shell/nav

- `FinanzasNav.tsx`: agregar a `FinanzasView` las vistas `'arqueo'` y `'cierre-caja'`; nuevo grupo «Evidencia operativa».
- `FinanzasNav` se vuelve **consciente del rol**: si el usuario es solo `RECEPCION`, mostrar únicamente «Arqueo», «Cierre de caja», «Ayuda» y «Salir» (sin finanzas). Dirección/Tesorería ven todo.
- `FinanzasShell.tsx`: agregar las dos vistas a `VIEW_KEYS`, `renderView` (lazy) y `KEEP_ALIVE_VIEWS` (para el borrador del cierre).
- El asistente C1–C6 guarda borrador vía `guardarBorrador` al cambiar de paso; `confirmar` solo en C6.

---

## 10. Archivos a crear / editar

### Crear

| Archivo | Responsabilidad |
|---|---|
| `src/finanzas/evidencia/domain/integrantes.ts` | `Integrante` |
| `src/finanzas/evidencia/domain/arqueos.ts` | `Arqueo` + validaciones |
| `src/finanzas/evidencia/domain/cierres.ts` | `Cierre`/`IntegranteCierre`/`Movimiento` + funciones puras |
| `src/finanzas/evidencia/domain/historial.ts` | `HistorialCambio` |
| `src/finanzas/evidencia/domain/permissions.ts` | `EvidencePermissionAction` + matriz |
| `src/finanzas/evidencia/domain/errors.ts` | catálogo de errores |
| `src/finanzas/evidencia/application/arqueos-service.ts` | `ArqueosService` |
| `src/finanzas/evidencia/application/cierres-service.ts` | `CierresService` |
| `src/finanzas/evidencia/repositories/evidencia-repositories.ts` | interfaces de repos |
| `src/finanzas/evidencia/repositories/mapping-evidencia.ts` | mapeo row↔dominio |
| `src/finanzas/evidencia/repositories/supabase-evidencia-repositories.ts` | implementaciones Supabase |
| `src/finanzas/evidencia/ui/*.tsx` | pantallas A1/A2/C1–C6 |
| `src/finanzas/presentation/evidencia.ts` | handlers |
| `src/pages/api/evidencia/*.ts` | endpoints |
| `src/finanzas/evidencia/domain/__tests__/*.test.ts` | tests de dominio |
| `src/finanzas/evidencia/application/__tests__/*.test.ts` | tests de servicio |
| `supabase/migrations/046_evidencia.sql` | tablas + RLS + seed |

### Editar

| Archivo | Cambio |
|---|---|
| `src/finanzas/domain/types.ts` | `RoleCode` + `RECEPCION`; `DomainErrorCode` + códigos de evidencia |
| `src/finanzas/domain/roles.ts` | `EVIDENCE_ROLE_CODES` (opcional) |
| `src/finanzas/domain/errors.ts` | `DOMAIN_ERROR_CODES` + códigos |
| `src/finanzas/presentation/container.ts` | cablear `arqueos`/`cierres` |
| `src/finanzas/ui/FinanzasNav.tsx` | vistas + nav por rol |
| `src/finanzas/ui/FinanzasShell.tsx` | vistas + lazy + keep-alive |
| `src/finanzas/index.ts` | exportar módulo de evidencia |

---

## 11. Tests

- `porcentajeObservado`: base > 0 calcula; base = 0 → null (sin división por cero).
- `importeALiquidar`/`totalPagado`/`diferenciaPago` en unidades menores, sin float.
- `ArqueosService.confirmar`: idempotencia (retry no duplica); importes negativos rechazados; vacío ≡ 0.
- `ArqueosService.corregir`: versión nueva + historial con snapshot anterior + motivo obligatorio.
- `CierresService.confirmar`: un cierre por jornada (`CIERRE_DUPLICADO`); categoría mínima; `coincide=false` sin motivo → `MOTIVO_REQUERIDO`; diferencia ≠ 0 → `DIFERENCIA_PAGO`.
- `CierresService.corregir`: revalida invariantes + historial.
- Permisos: `RECEPCION` confirma/ve pero no corrige; sin acceso a acciones financieras.

---

## 12. Riesgos

| Riesgo | Tratamiento |
|---|---|
| Recepción acceda a finanzas | No está en `RBAC_MATRIX` financiera; RLS de finanzas sin grants nuevos. |
| Divergencia evidencia vs libro | Naturaleza de referencia manual documentada; ayuda lo aclara. |
| Doble confirmación | `idempotency_key` + UNIQUE por jornada. |
| Importes con float | `numeric(18,2)` + `toMinor` (bigint) en dominio. |
| Historial incompleto | `evidencia_historial` append-only con snapshot anterior/nuevo. |

---

## 13. Roadmap de implementación (para Apply)

1. **R0 — Fundaciones:** entidades + funciones puras + tests de dominio.
2. **R1 — Permisos/roles:** `RECEPCION` en `RoleCode` + matriz de evidencia + seed de rol.
3. **R2 — Persistencia:** migración `046` (tablas + RLS) + repos + mapping.
4. **R3 — Arqueo:** servicio + handlers + UI A1/A2 + endpoints.
5. **R4 — Cierre:** servicio + handlers + UI C1–C6 (borrador + confirmación) + endpoints.
6. **R5 — Correcciones:** `corregir` + historial + consulta de reportes.
7. **R6 — Integración de shell/nav por rol + Verify** (`typecheck`/`lint`/`build`/tests).

---

## 14. Decisiones cerradas (confirmadas con el dueño)

1. **Recepción puede corregir**, pero **solo sus propios registros** (`createdBy === actor`). Reflejado en §5 y §6.2.
2. **Administración de integrantes:** v1 con seed + «Otro» puntual; CRUD diferido.
3. **Endpoints:** `src/pages/api/evidencia/`.
4. **Moneda única ARS** en tablas de evidencia (sin columna `currency` por importe).

---

## 15. Límite firme

El módulo **no** importa ni invoca `journal-service`, `account-movements`, `periods`, `masters`, `persons` ni `audit`. Cualquier intento de generar asiento o escribir en `/finanzas` queda fuera de alcance y bloquea la fase Apply.
