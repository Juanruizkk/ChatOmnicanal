# Planes y límites por negocio — diseño

Fecha: 2026-12-07 · Estado: aprobado en charla, pendiente de revisión escrita
Ramas: `feat/planes` en `apps/api` y `apps/web` (worktrees en `.worktrees/planes`)

## Problema

Hoy el plan de un negocio es solo informativo. `Tenant.Plan` (`Basic`/`Pro`), `Tenant.Status` y
`Tenant.ConversationQuota` se editan desde el admin pero ningún flujo los consulta:

- Al registrarse, el negocio queda `Basic` + `Active`, sin cupo y sin pagar.
- Un negocio `Basic` puede conectar los 3 canales.
- Un negocio `Suspended` sigue con el bot respondiendo.
- El cupo nunca frena ni avisa.
- La landing vende "Un canal" (USD 50, canales extra a USD 30) y "Pack completo" (USD 90); el código no
  conoce esos nombres ni esos límites.

## Objetivo

1. Todo negocio nuevo arranca en una **prueba** de 14 días: completa su info y simula con un tope
   diario, pero no conecta canales.
2. Dos planes pagos, **Un canal** y **Pack completo**, cuyos valores se editan desde el admin.
3. El sistema controla de verdad: canales, agentes, cupo de conversaciones (solo avisa) y etiquetado
   de anuncios.
4. El superadmin asigna el plan a mano después de recibir el pago (el pago online queda fuera).

## Fuera de alcance

- Cobro online (Mercado Pago / Stripe) y renovación automática.
- Vista comparativa de consumo de todos los clientes (solo se agrega la columna "Cupo del mes").
- Crear o borrar planes: son tres fijos, editables.

## Modelo de datos

### Enum `TenantPlan`

`Trial`, `Basic` (se muestra "Un canal"), `Pro` (se muestra "Pack completo").
Se conservan `Basic`/`Pro` porque ya se guardan como texto en la base; el nombre visible sale de la tabla.

### Entidad nueva `PlanDefinition` (no es por tenant)

| Campo | Tipo | Trial | Basic | Pro |
|---|---|---|---|---|
| `Plan` (único) | `TenantPlan` | Trial | Basic | Pro |
| `DisplayName` | string | Prueba | Un canal | Pack completo |
| `MonthlyPriceUsd` | decimal | 0 | 50 | 90 |
| `IncludedChannels` | int | 0 | 1 | 3 |
| `ExtraChannelPriceUsd` | decimal? | null | 30 | null |
| `MonthlyConversationQuota` | int | 0 | 500 | 1500 |
| `MaxAgents` | int | 1 | 2 | 5 |
| `AdTaggingEnabled` | bool | false | false | true |
| `DailySimulationLimit` | int? | 30 | null | null |
| `TrialDays` | int? | 14 | null | null |

Los valores de cupo y agentes son iniciales; se ajustan desde el admin. `null` en
`DailySimulationLimit` significa sin tope. Se siembran las tres filas en la migración.

### Cambios en `Tenant`

- `TrialEndsAt` (`DateTime?`): se fija al crear el negocio (`now + TrialDays`). Se puede extender desde el admin.
- `ExtraChannels` (`int`, default 0): canales comprados aparte. Solo cuenta en planes con `ExtraChannelPriceUsd`.
- `ConversationQuota` (ya existe) pasa a ser **override opcional**: `null` = usa el del plan.
- Default de `Plan` para negocios nuevos: `Trial`.

### Migración de datos

Los negocios existentes conservan su plan actual (`Basic` → Un canal, `Pro` → Pack completo) y su
estado. A ninguno se le pone `Trial`. Se recomienda revisar en el admin los que tengan más canales que
su plan: **no se desconectan** canales ya conectados, solo se impide conectar nuevos.

## Servicio de permisos: `IPlanEntitlementsService`

Único lugar que responde "qué puede hacer este negocio y cuánto lleva usado". Todo control lo consulta;
ningún otro código lee `PlanDefinition` para decidir.

```csharp
Task<TenantEntitlements> GetAsync(Guid tenantId, CancellationToken ct);

record TenantEntitlements(
    TenantPlan Plan, string PlanName, TenantStatus Status,
    bool IsTrial, DateTime? TrialEndsAt, bool TrialExpired,
    int MaxChannels, int ActiveChannels,          // MaxChannels = IncludedChannels + ExtraChannels (tope 3)
    int MaxAgents, int UsedAgentSeats,            // memberships + invitaciones pendientes
    int ConversationQuota, int ConversationsThisMonth,
    bool AdTaggingEnabled,
    int? DailySimulationLimit, int SimulationsToday,
    bool BotEnabled);                             // Status == Active && !(IsTrial)
```

Reglas:

- **Conversación del cupo:** conversación distinta con al menos un `UsageEvent` `bot_response` con
  `ConversationId` no nulo dentro del mes calendario en curso (UTC).
- **Simulaciones de hoy:** `UsageEvent` `bot_response` con `ConversationId == null` del día (UTC).
- **Prueba vencida:** `IsTrial && TrialEndsAt < now`.
- **Bot habilitado:** solo negocios `Active` con plan pago. Un Trial no tiene canales, así que no aplica.

## Controles (la API decide; el panel solo refleja)

Cuando un control frena, la API responde **403** con cuerpo
`{ "code": "<codigo>", "message": "<texto en castellano>" }`.

| Punto | Lugar en el código | Regla | Código |
|---|---|---|---|
| Conectar canal | `ChannelManagementService.Connect*Async`, `MetaConnectService.SelectPageAsync` / `ConnectWithCodeAsync` | `ActiveChannels < MaxChannels` y estado `Active`. En Trial, siempre falla. | `limite_canales` / `plan_en_prueba` |
| Invitar agente | `MembershipService.InviteAsync` | `UsedAgentSeats < MaxAgents` | `limite_agentes` |
| Simular | `BotSimulateController.Simulate` | No vencida la prueba, estado no Suspended/Cancelled, `SimulationsToday < DailySimulationLimit` (si hay tope). Exceder el tope diario responde **429**. | `prueba_vencida` / `negocio_suspendido` / `limite_simulacion_diaria` |
| Bot en canales reales | `MessageProcessingService`, antes de `_stateRouter.RouteInboundMessageAsync` | Si `!BotEnabled`: el mensaje se guarda y la conversación pasa a la bandeja (`InQueue`) sin respuesta del bot. | — |
| Etiqueta de anuncio | `ConversationService` (los 5 lugares que proyectan `ReferralJson`) | Si `!AdTaggingEnabled`, devuelve `ReferralJson = null`. El dato se sigue guardando. | — |
| Cupo de conversaciones | — | **No corta.** Solo se informa (ver pantallas). | — |

Reconectar un canal que ya existe (mismo `PhoneNumberId` / `PageId` / `IgUserId`) no cuenta como canal
nuevo.

## API nueva

- `GET /api/me/plan` → `TenantEntitlements` del negocio actual (para el panel del cliente).
- `GET /api/admin/plans` → las tres `PlanDefinition`.
- `PUT /api/admin/plans/{plan}` → edita una; queda en el registro de auditoría (`AdminAction.PlanUpdated`).
- `PUT /api/admin/tenants/{id}/config` (existe) suma `TrialEndsAt` y `ExtraChannels`.
- `TenantAdminDto` suma `ConversationsThisMonth` y `EffectiveQuota` para la columna "Cupo del mes".

## Pantallas

### Admin

- **Planes** (nueva entrada en el menú, debajo de "Negocios"): tres tarjetas con todos los campos
  editables y guardado por tarjeta.
- **Detalle del negocio → Configuración:** selector de plan (incluye Prueba), fecha de fin de prueba
  con botón "+7 días", canales extra (solo si el plan los admite), cupo propio opcional y una barra con
  el uso del cupo del mes.
- **Lista de Negocios:** columna "Cupo del mes" (`340/500`), en ámbar desde el 80% y en rojo desde el 100%.
  Filtro por plan con los nombres nuevos.

### Panel del cliente

- Etiqueta con el plan en la barra lateral. En prueba: "Prueba · quedan N días".
- Aviso arriba del contenido cuando: la prueba vence en 3 días o menos, ya venció, el cupo supera el
  80% o el 100%, o el negocio está suspendido. Texto con invitación a contactar.
- **Canales:** botones de conectar desactivados con el motivo ("Tu plan incluye 1 canal", "Activá un
  plan para conectar canales").
- **Equipo:** botón de invitar desactivado al llegar al máximo.
- **Simulación:** contador "Te quedan N respuestas hoy" en prueba. Al llegar al tope, mensaje claro en
  lugar del error genérico.
- El panel traduce los códigos de la tabla de controles a mensajes en castellano. Ante un 403 con
  código conocido, nunca muestra "Algo salió mal".

## Manejo de errores

- Si `GetAsync` no encuentra el negocio o su plan, lanza una excepción y la request falla con 500. No se
  asume un plan por defecto: un control mal resuelto no debe abrir permisos.
- Los controles se evalúan dentro de la misma request, sin caché. El costo es de 3 a 5 consultas chicas
  y solo en acciones poco frecuentes. La excepción es el bot en canales reales, que corre en cada
  mensaje: ahí basta con leer plan y estado del tenant, sin contar uso.

## Pruebas

- **Unitarias (`PlanEntitlementsService`):** cálculo de `MaxChannels` con extras y tope 3, prueba
  vencida, conteo del cupo mensual (ignora simulaciones y meses anteriores), conteo de simulaciones del
  día, override de cupo.
- **Integración (contra la API real con la base de pruebas):**
  - Trial no puede conectar canal (403 `plan_en_prueba`).
  - Un canal con 1 activo no puede conectar otro; con `ExtraChannels = 1` sí puede.
  - Invitar por encima de `MaxAgents` devuelve 403.
  - Simulación 31 del día en Trial devuelve 429; prueba vencida devuelve 403.
  - Negocio suspendido: el mensaje entrante queda en la bandeja y el bot no responde.
  - Plan sin etiquetado devuelve `referralJson` nulo.
  - Editar un plan desde el admin queda auditado.
- **Web:** pruebas de los componentes de aviso y de la traducción de códigos de error.
