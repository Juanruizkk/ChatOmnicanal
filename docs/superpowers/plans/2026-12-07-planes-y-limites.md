# Planes y límites por negocio — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el plan de cada negocio (Prueba, Un canal, Pack completo) limite de verdad canales, agentes, simulación y etiquetado de anuncios, avise del cupo mensual y se configure desde el panel de admin.

**Architecture:** Una tabla `plan_definitions` (3 filas editables) y un único servicio `IPlanEntitlementsService` que responde "qué puede hacer este negocio y cuánto lleva usado". Cada punto de control (conectar canal, invitar, simular, responder con el bot, mostrar anuncio) lo consulta. Cuando frena, lanza `PlanLimitException` y un filtro MVC la convierte en `403`/`429` con `{ code, message }`. El panel lee `GET /api/me/plan` para avisos y botones desactivados; el admin edita planes y la config de cada negocio.

**Tech Stack:** .NET 8, EF Core 8 + Npgsql (Postgres/pgvector), xUnit + Testcontainers (pruebas de integración), React 18 + Vite + TanStack Query + Tailwind, Vitest (entorno node, solo `*.test.ts`).

**Spec:** `docs/superpowers/specs/2026-12-07-planes-y-limites-design.md`

---

## Dónde se trabaja

`apps/api` y `apps/web` son **dos repos git separados**. Hay un worktree por repo, ambos en la rama `feat/planes`:

| Repo | Worktree (abreviado `API/` y `WEB/` en este plan) |
|---|---|
| API | `C:\JUAN RUIZ\Trabajos\ChatOmnicanal\apps\api\.worktrees\planes` |
| Web | `C:\JUAN RUIZ\Trabajos\ChatOmnicanal\apps\web\.worktrees\planes` |

- Cada commit se hace **dentro del worktree que corresponde** (`git -C <worktree> ...`).
- Las pruebas de la API necesitan Docker corriendo (Testcontainers levanta Postgres). La suite completa tarda ~2 min.
- Comando para una clase de pruebas: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~<Clase>"`.
- Pruebas web: `npx vitest run` dentro de `WEB/`. Chequeo de tipos: `npx tsc -b --noEmit` dentro de `WEB/`.

## Mapa de archivos

**API — nuevos**
- `src/ChatOmnicanal.Domain/Entities/PlanDefinition.cs` — valores de un plan.
- `src/ChatOmnicanal.Infrastructure/Persistence/Configurations/PlanDefinitionConfiguration.cs` — tabla + 3 filas sembradas.
- `src/ChatOmnicanal.Application/Plans/TenantEntitlements.cs` — record con permisos y uso.
- `src/ChatOmnicanal.Application/Plans/PlanLimitException.cs` — excepción + códigos.
- `src/ChatOmnicanal.Application/Plans/IPlanEntitlementsService.cs`
- `src/ChatOmnicanal.Application/Plans/IPlanDefinitionService.cs` — + DTOs de admin.
- `src/ChatOmnicanal.Infrastructure/Plans/PlanEntitlementsService.cs`
- `src/ChatOmnicanal.Infrastructure/Plans/PlanDefinitionService.cs`
- `src/ChatOmnicanal.API/Middleware/PlanLimitExceptionFilter.cs`
- `src/ChatOmnicanal.API/Controllers/PlanController.cs` — `GET /api/me/plan`.
- `src/ChatOmnicanal.API/Controllers/AdminPlansController.cs` — `GET/PUT /api/admin/plans`.
- `tests/ChatOmnicanal.Integration.Tests/Plans/*.cs` — pruebas nuevas.

**API — modificados**
- `Domain/Enums/TenantPlan.cs`, `Domain/Enums/AdminAction.cs`, `Domain/Entities/Tenant.cs`
- `Application/Common/Interfaces/IApplicationDbContext.cs`, `Infrastructure/Persistence/ApplicationDbContext.cs`
- `Infrastructure/DependencyInjection.cs`, `API/Program.cs`
- `Infrastructure/Services/TenantService.cs` (alta en Prueba)
- `Infrastructure/Channels/ChannelManagementService.cs`, `Infrastructure/Channels/Meta/MetaConnectService.cs`, `Application/Channels/Meta/MetaContracts.cs`, `API/Controllers/MetaController.cs`
- `Infrastructure/Services/MembershipService.cs`
- `API/Controllers/BotSimulateController.cs`
- `Infrastructure/Conversations/ConversationStateRouter.cs`
- `Infrastructure/Conversations/ConversationService.cs`
- `Application/Admin/DTOs/TenantAdminDto.cs`, `Application/Admin/DTOs/UpdateTenantConfigRequest.cs`, `Infrastructure/Admin/TenantAdminService.cs`
- `tests/.../Infrastructure/DatabaseFixture.cs`, `tests/.../Admin/AdminTenantsControllerTests.cs`

**Web — nuevos**
- `src/lib/plan.ts` + `src/lib/plan.test.ts` — mensajes por código y reglas de avisos.
- `src/services/plan.ts`, `src/hooks/usePlan.ts`
- `src/components/layout/PlanBanner.tsx`
- `src/pages/AdminPlansPage.tsx`

**Web — modificados**
- `src/types/api.types.ts`, `src/services/admin.ts`, `src/hooks/useAdmin.ts`, `src/services/meta.ts`, `src/hooks/useMeta.ts`, `src/mocks/handlers.ts`
- `src/router.tsx`, `src/components/layout/AdminLayout.tsx`, `src/components/layout/AppLayout.tsx`, `src/components/layout/Sidebar.tsx`
- `src/pages/AdminTenantDetailPage.tsx`, `src/components/admin/TenantTable.tsx`, `src/components/admin/TenantFilters.tsx`
- `src/pages/SettingsChannelsPage.tsx`, `src/components/settings/MetaConnectCard.tsx`, `src/components/settings/InviteAgentModal.tsx`, `src/components/simulation/BotSimulationChat.tsx`

---

## PARTE A — API

### Task 1: Modelo de datos de planes + migración

**Files:**
- Modify: `API/src/ChatOmnicanal.Domain/Enums/TenantPlan.cs`
- Modify: `API/src/ChatOmnicanal.Domain/Enums/AdminAction.cs`
- Modify: `API/src/ChatOmnicanal.Domain/Entities/Tenant.cs`
- Create: `API/src/ChatOmnicanal.Domain/Entities/PlanDefinition.cs`
- Create: `API/src/ChatOmnicanal.Infrastructure/Persistence/Configurations/PlanDefinitionConfiguration.cs`
- Modify: `API/src/ChatOmnicanal.Application/Common/Interfaces/IApplicationDbContext.cs`
- Modify: `API/src/ChatOmnicanal.Infrastructure/Persistence/ApplicationDbContext.cs:52`
- Create: migración `AddPlanDefinitions` en `API/src/ChatOmnicanal.Infrastructure/Persistence/Migrations/`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/PlanDefinitionSeedTests.cs`

- [ ] **Step 1: Escribir la prueba que falla**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/PlanDefinitionSeedTests.cs
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class PlanDefinitionSeedTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public PlanDefinitionSeedTests(DatabaseFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Migration_seeds_the_three_plans()
    {
        using var scope = _fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var plans = await db.PlanDefinitions.AsNoTracking().ToDictionaryAsync(p => p.Plan);

        Assert.Equal(3, plans.Count);
        Assert.Equal(0, plans[TenantPlan.Trial].IncludedChannels);
        Assert.Equal(14, plans[TenantPlan.Trial].TrialDays);
        Assert.Equal(30, plans[TenantPlan.Trial].DailySimulationLimit);
        Assert.Equal("Un canal", plans[TenantPlan.Basic].DisplayName);
        Assert.Equal(1, plans[TenantPlan.Basic].IncludedChannels);
        Assert.Equal(30m, plans[TenantPlan.Basic].ExtraChannelPriceUsd);
        Assert.False(plans[TenantPlan.Basic].AdTaggingEnabled);
        Assert.Equal("Pack completo", plans[TenantPlan.Pro].DisplayName);
        Assert.Equal(3, plans[TenantPlan.Pro].IncludedChannels);
        Assert.True(plans[TenantPlan.Pro].AdTaggingEnabled);
    }
}
```

- [ ] **Step 2: Verificar que no compila**

Run: `dotnet build API/ChatOmnicanal.sln -v q`
Expected: error `'ApplicationDbContext' does not contain a definition for 'PlanDefinitions'`.

- [ ] **Step 3: Enums y entidades**

```csharp
// API/src/ChatOmnicanal.Domain/Enums/TenantPlan.cs
namespace ChatOmnicanal.Domain.Enums;

/// <summary>Se guarda como texto. Basic = "Un canal", Pro = "Pack completo" (el nombre visible sale de PlanDefinition).</summary>
public enum TenantPlan
{
    Basic,
    Pro,
    Trial
}
```

En `AdminAction.cs`, agregar al final de la lista (después de `LlmPricingDeleted`):

```csharp
    LlmPricingDeleted,
    PlanUpdated
```

En `Tenant.cs`, debajo de `public int? ConversationQuota { get; set; }`:

```csharp
    /// <summary>Override del cupo mensual; null = usa el del plan.</summary>
    public int? ConversationQuota { get; set; }
    /// <summary>Fin de la prueba gratis (solo plan Trial).</summary>
    public DateTime? TrialEndsAt { get; set; }
    /// <summary>Canales comprados aparte (solo cuentan en planes con precio de canal extra).</summary>
    public int ExtraChannels { get; set; }
```

```csharp
// API/src/ChatOmnicanal.Domain/Entities/PlanDefinition.cs
using ChatOmnicanal.Domain.Common;
using ChatOmnicanal.Domain.Enums;

namespace ChatOmnicanal.Domain.Entities;

/// <summary>Valores de un plan. Hay una fila por TenantPlan y se editan desde el admin.</summary>
public class PlanDefinition : BaseEntity
{
    public TenantPlan Plan { get; set; }
    public string DisplayName { get; set; } = string.Empty;
    public decimal MonthlyPriceUsd { get; set; }
    public int IncludedChannels { get; set; }
    /// <summary>null = el plan no admite canales extra.</summary>
    public decimal? ExtraChannelPriceUsd { get; set; }
    public int MonthlyConversationQuota { get; set; }
    /// <summary>Personas en el equipo, incluido el dueño.</summary>
    public int MaxAgents { get; set; }
    public bool AdTaggingEnabled { get; set; }
    /// <summary>Respuestas simuladas por día; null = sin tope.</summary>
    public int? DailySimulationLimit { get; set; }
    /// <summary>Duración de la prueba (solo Trial).</summary>
    public int? TrialDays { get; set; }
}
```

- [ ] **Step 4: Configuración EF con las filas sembradas**

```csharp
// API/src/ChatOmnicanal.Infrastructure/Persistence/Configurations/PlanDefinitionConfiguration.cs
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace ChatOmnicanal.Infrastructure.Persistence.Configurations;

public class PlanDefinitionConfiguration : IEntityTypeConfiguration<PlanDefinition>
{
    public void Configure(EntityTypeBuilder<PlanDefinition> builder)
    {
        builder.ToTable("plan_definitions");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Plan).HasConversion<string>().HasMaxLength(20);
        builder.HasIndex(p => p.Plan).IsUnique();
        builder.Property(p => p.DisplayName).IsRequired().HasMaxLength(100);
        builder.Property(p => p.MonthlyPriceUsd).HasPrecision(10, 2);
        builder.Property(p => p.ExtraChannelPriceUsd).HasPrecision(10, 2);

        var seededAt = new DateTime(2026, 12, 7, 0, 0, 0, DateTimeKind.Utc);
        builder.HasData(
            new
            {
                Id = Guid.Parse("8f1c2a10-0000-4000-8000-000000000001"),
                Plan = TenantPlan.Trial, DisplayName = "Prueba", MonthlyPriceUsd = 0m,
                IncludedChannels = 0, ExtraChannelPriceUsd = (decimal?)null, MonthlyConversationQuota = 0,
                MaxAgents = 1, AdTaggingEnabled = false, DailySimulationLimit = (int?)30, TrialDays = (int?)14,
                CreatedAt = seededAt, UpdatedAt = seededAt
            },
            new
            {
                Id = Guid.Parse("8f1c2a10-0000-4000-8000-000000000002"),
                Plan = TenantPlan.Basic, DisplayName = "Un canal", MonthlyPriceUsd = 50m,
                IncludedChannels = 1, ExtraChannelPriceUsd = (decimal?)30m, MonthlyConversationQuota = 500,
                MaxAgents = 2, AdTaggingEnabled = false, DailySimulationLimit = (int?)null, TrialDays = (int?)null,
                CreatedAt = seededAt, UpdatedAt = seededAt
            },
            new
            {
                Id = Guid.Parse("8f1c2a10-0000-4000-8000-000000000003"),
                Plan = TenantPlan.Pro, DisplayName = "Pack completo", MonthlyPriceUsd = 90m,
                IncludedChannels = 3, ExtraChannelPriceUsd = (decimal?)null, MonthlyConversationQuota = 1500,
                MaxAgents = 5, AdTaggingEnabled = true, DailySimulationLimit = (int?)null, TrialDays = (int?)null,
                CreatedAt = seededAt, UpdatedAt = seededAt
            });
    }
}
```

- [ ] **Step 5: DbSet en la interfaz y en el contexto**

En `IApplicationDbContext.cs`, debajo de `DbSet<BotPersona> BotPersonas { get; }`:

```csharp
    DbSet<PlanDefinition> PlanDefinitions { get; }
```

En `ApplicationDbContext.cs`, debajo de `public DbSet<BotPersona> BotPersonas => Set<BotPersona>();`:

```csharp
    public DbSet<PlanDefinition> PlanDefinitions => Set<PlanDefinition>();
```

- [ ] **Step 6: Crear la migración**

Run (desde `API/`):
```bash
dotnet ef migrations add AddPlanDefinitions --project src/ChatOmnicanal.Infrastructure --startup-project src/ChatOmnicanal.API --output-dir Persistence/Migrations
```
Expected: se crean `Persistence/Migrations/<fecha>_AddPlanDefinitions.cs` y `.Designer.cs`, y cambia el snapshot. Abrir el `.cs` y verificar que tiene: `CreateTable("plan_definitions")`, `InsertData` con 3 filas, y `AddColumn` de `TrialEndsAt` (nullable) y `ExtraChannels` (int, `defaultValue: 0`) en `tenants`. No debe tocar ninguna otra tabla.

- [ ] **Step 7: Correr la prueba**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~PlanDefinitionSeedTests"`
Expected: PASS (1 prueba).

- [ ] **Step 8: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): tabla plan_definitions con Prueba, Un canal y Pack completo"
```

---

### Task 2: Datos de prueba con plan explícito

Hasta ahora `SeedUserWithTenantAsync` crea negocios `Basic` (default de la entidad). Con los límites nuevos, un `Basic` no puede conectar Messenger + Instagram juntos, y varias pruebas existentes lo hacen. Las pruebas existentes pasan a sembrar `Pro` (sin límites prácticos) y las nuevas eligen el plan.

**Files:**
- Modify: `API/tests/ChatOmnicanal.Integration.Tests/Infrastructure/DatabaseFixture.cs` (método `SeedUserWithTenantAsync`)

- [ ] **Step 1: Cambiar la firma y el cuerpo**

Reemplazar el método `SeedUserWithTenantAsync` completo por:

```csharp
    public async Task<(User user, Tenant tenant)> SeedUserWithTenantAsync(
        TenantPlan plan = TenantPlan.Pro,
        TenantStatus status = TenantStatus.Active,
        DateTime? trialEndsAt = null,
        int extraChannels = 0)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();

        var user = new User
        {
            ClerkId = $"clerk_{Guid.NewGuid():N}",
            Email = $"user_{Guid.NewGuid():N}@test.com",
            Name = "Test User"
        };

        var tenant = new Tenant
        {
            Name = $"Tenant {Guid.NewGuid():N}",
            Plan = plan,
            Status = status,
            TrialEndsAt = trialEndsAt,
            ExtraChannels = extraChannels
        };

        var membership = new Membership
        {
            TenantId = tenant.Id,
            UserId = user.Id,
            Role = UserRole.Owner
        };

        db.Users.Add(user);
        db.Tenants.Add(tenant);
        db.Memberships.Add(membership);
        await db.SaveChangesAsync();

        return (user, tenant);
    }
```

- [ ] **Step 2: Correr toda la suite**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests`
Expected: todas pasan (87 = 86 previas + 1 de Task 1).

- [ ] **Step 3: Commit**

```bash
git -C API add -A
git -C API commit -m "test: los negocios sembrados eligen plan (Pro por defecto)"
```

---

### Task 3: Servicio de permisos (`IPlanEntitlementsService`)

**Files:**
- Create: `API/src/ChatOmnicanal.Application/Plans/TenantEntitlements.cs`
- Create: `API/src/ChatOmnicanal.Application/Plans/PlanLimitException.cs`
- Create: `API/src/ChatOmnicanal.Application/Plans/IPlanEntitlementsService.cs`
- Create: `API/src/ChatOmnicanal.Infrastructure/Plans/PlanEntitlementsService.cs`
- Modify: `API/src/ChatOmnicanal.Infrastructure/DependencyInjection.cs` (junto a `ITenantService`, línea ~47)
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/PlanEntitlementsServiceTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/PlanEntitlementsServiceTests.cs
using ChatOmnicanal.Application.Plans;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class PlanEntitlementsServiceTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public PlanEntitlementsServiceTests(DatabaseFixture fixture) => _fixture = fixture;

    private async Task<TenantEntitlements> GetAsync(Guid tenantId)
    {
        using var scope = _fixture.Factory.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<IPlanEntitlementsService>().GetAsync(tenantId);
    }

    [Fact]
    public async Task Basic_plan_adds_extra_channels()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic, extraChannels: 1);
        var e = await GetAsync(tenant.Id);
        Assert.Equal(2, e.MaxChannels);
        Assert.Equal("Un canal", e.PlanName);
        Assert.True(e.BotEnabled);
    }

    [Fact]
    public async Task Pro_plan_ignores_extra_channels_and_caps_at_three()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Pro, extraChannels: 2);
        var e = await GetAsync(tenant.Id);
        Assert.Equal(3, e.MaxChannels);
        Assert.True(e.AdTaggingEnabled);
    }

    [Fact]
    public async Task Trial_reports_expiry_and_has_no_bot()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Trial, trialEndsAt: DateTime.UtcNow.AddDays(-1));
        var e = await GetAsync(tenant.Id);
        Assert.True(e.IsTrial);
        Assert.True(e.TrialExpired);
        Assert.False(e.BotEnabled);
        Assert.Equal(0, e.MaxChannels);
        Assert.Equal(30, e.DailySimulationLimit);
    }

    [Fact]
    public async Task Counts_bot_conversations_this_month_and_simulations_today()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var convA = Guid.NewGuid();
        var convOld = Guid.NewGuid();

        using (var scope = _fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            UsageEvent Ev(Guid? conv, string type = "bot_response") =>
                new() { TenantId = tenant.Id, ConversationId = conv, EventType = type, InputTokens = 1, OutputTokens = 1 };

            var old = Ev(convOld);
            db.UsageEvents.AddRange(Ev(convA), Ev(convA), Ev(null), Ev(convA, "embedding"), old);
            await db.SaveChangesAsync();

            // CreatedAt tiene setter protegido: se mueve el evento viejo al mes anterior por EF
            db.Entry(old).Property(u => u.CreatedAt).CurrentValue = DateTime.UtcNow.AddMonths(-1).AddDays(-1);
            await db.SaveChangesAsync();
        }

        var e = await GetAsync(tenant.Id);
        Assert.Equal(1, e.ConversationsThisMonth);
        Assert.Equal(1, e.SimulationsToday);
        Assert.Equal(500, e.ConversationQuota);
    }

    [Fact]
    public async Task Tenant_quota_override_wins_over_plan()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        using (var scope = _fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var t = await db.Tenants.FindAsync(tenant.Id);
            t!.ConversationQuota = 50;
            await db.SaveChangesAsync();
        }

        var e = await GetAsync(tenant.Id);
        Assert.Equal(50, e.ConversationQuota);
    }

    [Fact]
    public async Task Agent_seats_count_members_and_pending_invitations()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        using (var scope = _fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.Invitations.Add(new Invitation { TenantId = tenant.Id, Email = $"x_{Guid.NewGuid():N}@test.com" });
            await db.SaveChangesAsync();
        }

        var e = await GetAsync(tenant.Id);
        Assert.Equal(2, e.UsedAgentSeats); // dueño + invitación pendiente
        Assert.Equal(2, e.MaxAgents);
    }

    [Fact]
    public async Task Suspended_tenant_cannot_connect_channels()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Pro, TenantStatus.Suspended);
        using var scope = _fixture.Factory.Services.CreateScope();
        var svc = scope.ServiceProvider.GetRequiredService<IPlanEntitlementsService>();

        var ex = await Assert.ThrowsAsync<PlanLimitException>(() => svc.EnsureCanConnectChannelsAsync(tenant.Id, 1));
        Assert.Equal(PlanLimitCodes.NegocioSuspendido, ex.Code);
        Assert.False(await svc.IsBotEnabledAsync(tenant.Id));
    }
}
```

- [ ] **Step 2: Verificar que no compila**

Run: `dotnet build API/ChatOmnicanal.sln -v q`
Expected: error `The type or namespace name 'Plans' does not exist in the namespace 'ChatOmnicanal.Application'`.

- [ ] **Step 3: Contratos en Application**

```csharp
// API/src/ChatOmnicanal.Application/Plans/TenantEntitlements.cs
using ChatOmnicanal.Domain.Enums;

namespace ChatOmnicanal.Application.Plans;

/// <summary>Qué puede hacer un negocio según su plan y cuánto lleva usado. Lo lee el panel en /api/me/plan.</summary>
public record TenantEntitlements(
    TenantPlan Plan,
    string PlanName,
    TenantStatus Status,
    bool IsTrial,
    DateTime? TrialEndsAt,
    bool TrialExpired,
    int MaxChannels,
    int ActiveChannels,
    int MaxAgents,
    int UsedAgentSeats,
    int ConversationQuota,
    int ConversationsThisMonth,
    bool AdTaggingEnabled,
    int? DailySimulationLimit,
    int SimulationsToday,
    bool BotEnabled);
```

```csharp
// API/src/ChatOmnicanal.Application/Plans/PlanLimitException.cs
namespace ChatOmnicanal.Application.Plans;

public static class PlanLimitCodes
{
    public const string PlanEnPrueba = "plan_en_prueba";
    public const string NegocioSuspendido = "negocio_suspendido";
    public const string LimiteCanales = "limite_canales";
    public const string LimiteAgentes = "limite_agentes";
    public const string PruebaVencida = "prueba_vencida";
    public const string LimiteSimulacionDiaria = "limite_simulacion_diaria";
}

/// <summary>
/// El plan del negocio no permite la acción. PlanLimitExceptionFilter la convierte en
/// { code, message } con StatusCode (403 por defecto, 429 para el tope diario de simulación).
/// No hereda de InvalidOperationException a propósito: algunos controladores la mapean a 409.
/// </summary>
public class PlanLimitException : Exception
{
    public string Code { get; }
    public int StatusCode { get; }

    public PlanLimitException(string code, string message, int statusCode = 403) : base(message)
    {
        Code = code;
        StatusCode = statusCode;
    }
}
```

```csharp
// API/src/ChatOmnicanal.Application/Plans/IPlanEntitlementsService.cs
namespace ChatOmnicanal.Application.Plans;

/// <summary>Único lugar que decide qué permite el plan de un negocio. Nadie más lee PlanDefinition para decidir.</summary>
public interface IPlanEntitlementsService
{
    Task<TenantEntitlements> GetAsync(Guid tenantId, CancellationToken ct = default);

    /// <summary>Lanza PlanLimitException si el negocio está en prueba, suspendido o sin lugar para <paramref name="newChannels"/> canales nuevos.</summary>
    Task EnsureCanConnectChannelsAsync(Guid tenantId, int newChannels, CancellationToken ct = default);

    Task EnsureCanInviteAsync(Guid tenantId, CancellationToken ct = default);

    Task EnsureCanSimulateAsync(Guid tenantId, CancellationToken ct = default);

    /// <summary>Consulta liviana (sin contar uso): corre en cada mensaje entrante.</summary>
    Task<bool> IsBotEnabledAsync(Guid tenantId, CancellationToken ct = default);

    Task<bool> IsAdTaggingEnabledAsync(Guid tenantId, CancellationToken ct = default);
}
```

- [ ] **Step 4: Implementación**

```csharp
// API/src/ChatOmnicanal.Infrastructure/Plans/PlanEntitlementsService.cs
using ChatOmnicanal.Application.Common.Interfaces;
using ChatOmnicanal.Application.Plans;
using ChatOmnicanal.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace ChatOmnicanal.Infrastructure.Plans;

public class PlanEntitlementsService : IPlanEntitlementsService
{
    private const int MaxPossibleChannels = 3; // WhatsApp, Instagram, Messenger
    private const string BotResponse = "bot_response";

    private readonly IApplicationDbContext _db;

    public PlanEntitlementsService(IApplicationDbContext db) => _db = db;

    public async Task<TenantEntitlements> GetAsync(Guid tenantId, CancellationToken ct = default)
    {
        // Sin plan resuelto no se asume nada: un control mal resuelto no debe abrir permisos.
        var tenant = await _db.Tenants.AsNoTracking().FirstOrDefaultAsync(t => t.Id == tenantId, ct)
            ?? throw new InvalidOperationException($"Tenant {tenantId} not found");
        var plan = await _db.PlanDefinitions.AsNoTracking().FirstOrDefaultAsync(p => p.Plan == tenant.Plan, ct)
            ?? throw new InvalidOperationException($"Plan {tenant.Plan} is not configured");

        var now = DateTime.UtcNow;
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var dayStart = new DateTime(now.Year, now.Month, now.Day, 0, 0, 0, DateTimeKind.Utc);

        var activeChannels = await _db.Channels
            .CountAsync(c => c.TenantId == tenantId && c.Status == ChannelStatus.Active, ct);
        var members = await _db.Memberships.CountAsync(m => m.TenantId == tenantId, ct);
        var pendingInvites = await _db.Invitations
            .CountAsync(i => i.TenantId == tenantId && i.AcceptedAt == null, ct);
        var conversationsThisMonth = await _db.UsageEvents
            .Where(u => u.TenantId == tenantId && u.EventType == BotResponse
                        && u.ConversationId != null && u.CreatedAt >= monthStart)
            .Select(u => u.ConversationId)
            .Distinct()
            .CountAsync(ct);
        var simulationsToday = await _db.UsageEvents
            .CountAsync(u => u.TenantId == tenantId && u.EventType == BotResponse
                             && u.ConversationId == null && u.CreatedAt >= dayStart, ct);

        var isTrial = tenant.Plan == TenantPlan.Trial;
        var extras = plan.ExtraChannelPriceUsd.HasValue ? tenant.ExtraChannels : 0;

        return new TenantEntitlements(
            Plan: tenant.Plan,
            PlanName: plan.DisplayName,
            Status: tenant.Status,
            IsTrial: isTrial,
            TrialEndsAt: tenant.TrialEndsAt,
            TrialExpired: isTrial && tenant.TrialEndsAt.HasValue && tenant.TrialEndsAt.Value < now,
            MaxChannels: Math.Min(MaxPossibleChannels, plan.IncludedChannels + extras),
            ActiveChannels: activeChannels,
            MaxAgents: plan.MaxAgents,
            UsedAgentSeats: members + pendingInvites,
            ConversationQuota: tenant.ConversationQuota ?? plan.MonthlyConversationQuota,
            ConversationsThisMonth: conversationsThisMonth,
            AdTaggingEnabled: plan.AdTaggingEnabled,
            DailySimulationLimit: plan.DailySimulationLimit,
            SimulationsToday: simulationsToday,
            BotEnabled: tenant.Status == TenantStatus.Active && !isTrial);
    }

    public async Task EnsureCanConnectChannelsAsync(Guid tenantId, int newChannels, CancellationToken ct = default)
    {
        var e = await GetAsync(tenantId, ct);
        if (e.IsTrial)
            throw new PlanLimitException(PlanLimitCodes.PlanEnPrueba,
                "Durante la prueba no se pueden conectar canales. Escribinos para activar tu plan.");
        if (e.Status != TenantStatus.Active)
            throw new PlanLimitException(PlanLimitCodes.NegocioSuspendido,
                "Tu negocio está suspendido. Escribinos para reactivarlo.");
        if (newChannels > 0 && e.ActiveChannels + newChannels > e.MaxChannels)
            throw new PlanLimitException(PlanLimitCodes.LimiteCanales,
                $"Tu plan incluye {Canales(e.MaxChannels)} y ya tenés {Canales(e.ActiveChannels)} conectado{(e.ActiveChannels == 1 ? "" : "s")}.");
    }

    public async Task EnsureCanInviteAsync(Guid tenantId, CancellationToken ct = default)
    {
        var e = await GetAsync(tenantId, ct);
        if (e.UsedAgentSeats >= e.MaxAgents)
            throw new PlanLimitException(PlanLimitCodes.LimiteAgentes,
                $"Tu plan permite {e.MaxAgents} {(e.MaxAgents == 1 ? "persona" : "personas")} en el equipo, contando invitaciones pendientes.");
    }

    public async Task EnsureCanSimulateAsync(Guid tenantId, CancellationToken ct = default)
    {
        var e = await GetAsync(tenantId, ct);
        if (e.TrialExpired)
            throw new PlanLimitException(PlanLimitCodes.PruebaVencida,
                "Tu prueba terminó. Escribinos para activar tu plan y seguir usando el bot.");
        if (e.Status != TenantStatus.Active)
            throw new PlanLimitException(PlanLimitCodes.NegocioSuspendido,
                "Tu negocio está suspendido. Escribinos para reactivarlo.");
        if (e.DailySimulationLimit.HasValue && e.SimulationsToday >= e.DailySimulationLimit.Value)
            throw new PlanLimitException(PlanLimitCodes.LimiteSimulacionDiaria,
                $"Llegaste a las {e.DailySimulationLimit} respuestas de prueba de hoy. Mañana podés seguir probando.",
                statusCode: 429);
    }

    public async Task<bool> IsBotEnabledAsync(Guid tenantId, CancellationToken ct = default)
    {
        var t = await _db.Tenants.AsNoTracking()
            .Where(x => x.Id == tenantId)
            .Select(x => new { x.Plan, x.Status })
            .FirstOrDefaultAsync(ct);
        return t is not null && t.Status == TenantStatus.Active && t.Plan != TenantPlan.Trial;
    }

    public async Task<bool> IsAdTaggingEnabledAsync(Guid tenantId, CancellationToken ct = default)
    {
        var plan = await _db.Tenants.AsNoTracking()
            .Where(x => x.Id == tenantId)
            .Select(x => (TenantPlan?)x.Plan)
            .FirstOrDefaultAsync(ct);
        if (plan is null) return false;
        return await _db.PlanDefinitions.AsNoTracking()
            .Where(p => p.Plan == plan.Value)
            .Select(p => p.AdTaggingEnabled)
            .FirstOrDefaultAsync(ct);
    }

    private static string Canales(int n) => n == 1 ? "1 canal" : $"{n} canales";
}
```

- [ ] **Step 5: Registrar el servicio**

En `API/src/ChatOmnicanal.Infrastructure/DependencyInjection.cs`, debajo de `services.AddScoped<ITenantService, TenantService>();`:

```csharp
        services.AddScoped<ChatOmnicanal.Application.Plans.IPlanEntitlementsService, Plans.PlanEntitlementsService>();
```

- [ ] **Step 6: Correr las pruebas**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~PlanEntitlementsServiceTests"`
Expected: PASS (7 pruebas).

- [ ] **Step 7: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): servicio de permisos por plan (canales, agentes, cupo, simulación)"
```

---

### Task 4: Filtro que traduce `PlanLimitException` + `GET /api/me/plan` + alta en Prueba

**Files:**
- Create: `API/src/ChatOmnicanal.API/Middleware/PlanLimitExceptionFilter.cs`
- Modify: `API/src/ChatOmnicanal.API/Program.cs:10`
- Create: `API/src/ChatOmnicanal.API/Controllers/PlanController.cs`
- Modify: `API/src/ChatOmnicanal.Infrastructure/Services/TenantService.cs:15-30`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/PlanEndpointTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/PlanEndpointTests.cs
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class PlanEndpointTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public PlanEndpointTests(DatabaseFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task New_business_starts_in_a_14_day_trial()
    {
        var user = await _fixture.SeedUserWithoutTenantAsync();
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        (await client.PostAsJsonAsync("/api/tenants", new { name = "Mi Tienda" })).EnsureSuccessStatusCode();

        var plan = await client.GetFromJsonAsync<JsonElement>("/api/me/plan");
        Assert.Equal("Trial", plan.GetProperty("plan").GetString());
        Assert.Equal("Prueba", plan.GetProperty("planName").GetString());
        Assert.True(plan.GetProperty("isTrial").GetBoolean());
        var endsAt = plan.GetProperty("trialEndsAt").GetDateTime();
        Assert.InRange(endsAt, DateTime.UtcNow.AddDays(13.9), DateTime.UtcNow.AddDays(14.1));
    }

    [Fact]
    public async Task Me_plan_returns_limits_for_paid_plan()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        var plan = await client.GetFromJsonAsync<JsonElement>("/api/me/plan");
        Assert.Equal("Basic", plan.GetProperty("plan").GetString());
        Assert.Equal(1, plan.GetProperty("maxChannels").GetInt32());
        Assert.True(plan.GetProperty("botEnabled").GetBoolean());
    }

    [Fact]
    public async Task Me_plan_without_business_is_unauthorized()
    {
        var user = await _fixture.SeedUserWithoutTenantAsync();
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        var response = await client.GetAsync("/api/me/plan");
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }
}
```

- [ ] **Step 2: Verificar que fallan**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~PlanEndpointTests"`
Expected: FAIL (`/api/me/plan` responde 404).

- [ ] **Step 3: Filtro de excepción**

```csharp
// API/src/ChatOmnicanal.API/Middleware/PlanLimitExceptionFilter.cs
using ChatOmnicanal.Application.Plans;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace ChatOmnicanal.API.Middleware;

/// <summary>Convierte PlanLimitException en { code, message } para que el panel muestre el motivo en castellano.</summary>
public class PlanLimitExceptionFilter : IExceptionFilter
{
    public void OnException(ExceptionContext context)
    {
        if (context.Exception is not PlanLimitException ex) return;

        context.Result = new ObjectResult(new { code = ex.Code, message = ex.Message })
        {
            StatusCode = ex.StatusCode
        };
        context.ExceptionHandled = true;
    }
}
```

En `Program.cs`, reemplazar:

```csharp
builder.Services.AddControllers()
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
```

por:

```csharp
builder.Services.AddControllers(o => o.Filters.Add<PlanLimitExceptionFilter>())
    .AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
```

(`using ChatOmnicanal.API.Middleware;` ya está en el archivo.)

- [ ] **Step 4: Controlador `/api/me/plan`**

```csharp
// API/src/ChatOmnicanal.API/Controllers/PlanController.cs
using ChatOmnicanal.Application.Common.Interfaces;
using ChatOmnicanal.Application.Plans;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ChatOmnicanal.API.Controllers;

/// <summary>Plan del negocio actual: límites y uso, para avisos y botones del panel.</summary>
[ApiController]
[Route("api/me/plan")]
[Authorize]
public class PlanController : ControllerBase
{
    private readonly IPlanEntitlementsService _plans;
    private readonly ICurrentTenantService _currentTenant;

    public PlanController(IPlanEntitlementsService plans, ICurrentTenantService currentTenant)
    {
        _plans = plans;
        _currentTenant = currentTenant;
    }

    [HttpGet]
    public async Task<ActionResult<TenantEntitlements>> Get(CancellationToken ct)
    {
        if (!_currentTenant.IsAuthenticated) return Unauthorized();
        return Ok(await _plans.GetAsync(_currentTenant.TenantId, ct));
    }
}
```

- [ ] **Step 5: Alta en Prueba**

En `TenantService.cs`, reemplazar la línea `var tenant = new Tenant { Name = name };` por:

```csharp
        // Todo negocio nuevo arranca en prueba: completa su info y simula, pero no conecta canales
        var trialDays = await _db.PlanDefinitions
            .Where(p => p.Plan == TenantPlan.Trial)
            .Select(p => p.TrialDays)
            .FirstOrDefaultAsync(ct) ?? 14;

        var tenant = new Tenant
        {
            Name = name,
            Plan = TenantPlan.Trial,
            TrialEndsAt = DateTime.UtcNow.AddDays(trialDays)
        };
```

(`using ChatOmnicanal.Domain.Enums;` y `using Microsoft.EntityFrameworkCore;` ya están.)

- [ ] **Step 6: Correr las pruebas**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~PlanEndpointTests|FullyQualifiedName~OnboardingAndInvitationsTests|FullyQualifiedName~TenantsControllerTests"`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): alta en prueba de 14 días, GET /api/me/plan y errores de plan con código"
```

---

### Task 5: Límite de canales en la conexión manual

**Files:**
- Modify: `API/src/ChatOmnicanal.Infrastructure/Channels/ChannelManagementService.cs` (constructor + `ConnectWhatsAppAsync`, `ConnectInstagramAsync`, `ConnectMessengerAsync`)
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/ChannelLimitTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/ChannelLimitTests.cs
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class ChannelLimitTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public ChannelLimitTests(DatabaseFixture fixture) => _fixture = fixture;

    private static object WhatsApp() => new { phoneNumberId = $"pn_{Guid.NewGuid():N}", accessToken = "tok" };
    private static object Messenger() => new { pageId = $"page_{Guid.NewGuid():N}", accessToken = "tok" };

    private static async Task AssertPlanError(HttpResponseMessage response, string code)
    {
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(code, body.GetProperty("code").GetString());
        Assert.False(string.IsNullOrWhiteSpace(body.GetProperty("message").GetString()));
    }

    [Fact]
    public async Task Trial_cannot_connect_any_channel()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Trial, trialEndsAt: DateTime.UtcNow.AddDays(10));
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        await AssertPlanError(await client.PostAsJsonAsync("/api/channels/whatsapp", WhatsApp()), "plan_en_prueba");
    }

    [Fact]
    public async Task Basic_plan_allows_one_channel_and_blocks_the_second()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        (await client.PostAsJsonAsync("/api/channels/whatsapp", WhatsApp())).EnsureSuccessStatusCode();
        await AssertPlanError(await client.PostAsJsonAsync("/api/channels/messenger", Messenger()), "limite_canales");
    }

    [Fact]
    public async Task Reconnecting_the_same_channel_does_not_count_as_new()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        (await client.PostAsJsonAsync("/api/channels/whatsapp", WhatsApp())).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/channels/whatsapp", WhatsApp())).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Extra_channel_allows_a_second_one()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic, extraChannels: 1);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        (await client.PostAsJsonAsync("/api/channels/whatsapp", WhatsApp())).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/channels/messenger", Messenger())).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Suspended_business_cannot_connect()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Pro, TenantStatus.Suspended);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        await AssertPlanError(await client.PostAsJsonAsync("/api/channels/whatsapp", WhatsApp()), "negocio_suspendido");
    }
}
```

- [ ] **Step 2: Verificar que fallan**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~ChannelLimitTests"`
Expected: FAIL (las conexiones bloqueadas devuelven 200).

- [ ] **Step 3: Inyectar el servicio en `ChannelManagementService`**

Agregar el campo y el parámetro al constructor (manteniendo los existentes):

```csharp
    private readonly ChatOmnicanal.Application.Plans.IPlanEntitlementsService _plans;
```

En la firma del constructor, agregar al final `ChatOmnicanal.Application.Plans.IPlanEntitlementsService plans` y en el cuerpo `_plans = plans;`.

- [ ] **Step 4: Chequear el límite en los tres `Connect*Async`**

En cada uno de `ConnectWhatsAppAsync`, `ConnectInstagramAsync` y `ConnectMessengerAsync`, justo después de la consulta `var channel = await _db.Channels.FirstOrDefaultAsync(...)` y antes del `if (channel is null)`, insertar:

```csharp
        // Reconectar un canal que ya está activo no ocupa un lugar nuevo del plan
        var isNewChannel = channel is null || channel.Status != ChannelStatus.Active;
        await _plans.EnsureCanConnectChannelsAsync(tenantId, isNewChannel ? 1 : 0, ct);
```

- [ ] **Step 5: Correr las pruebas**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~ChannelLimitTests"`
Expected: PASS (5 pruebas).

- [ ] **Step 6: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): la conexión manual de canales respeta el plan"
```

---

### Task 6: Límite de canales con Facebook Login (elegir Messenger o Instagram)

Una Página con Instagram vinculado crea dos canales. Si al negocio le queda lugar para uno solo, la API responde `status = "choose_channel"` (reusa la Página guardada en caché, como `select_page`) y el panel vuelve a llamar a `connect/select` con `only`.

**Files:**
- Modify: `API/src/ChatOmnicanal.Application/Channels/Meta/MetaContracts.cs:94` (firma de `SelectPageAsync`)
- Modify: `API/src/ChatOmnicanal.Infrastructure/Channels/Meta/MetaConnectService.cs`
- Modify: `API/src/ChatOmnicanal.API/Controllers/MetaController.cs`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/MetaChannelLimitTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/MetaChannelLimitTests.cs
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ChatOmnicanal.Application.Channels.Meta;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class MetaChannelLimitTests : IClassFixture<DatabaseFixture>
{
    private static readonly Dictionary<string, string> MetaSettings = new()
    {
        ["Meta:AppId"] = "1234567890",
        ["Meta:AppSecret"] = "test_meta_app_secret",
        ["Meta:LoginConfigId"] = "cfg_987",
    };

    private readonly DatabaseFixture _fixture;
    public MetaChannelLimitTests(DatabaseFixture fixture) => _fixture = fixture;

    private string SeedPage()
    {
        var code = $"code_{Guid.NewGuid():N}";
        _fixture.Meta.PagesByCode[code] = new[]
        {
            new MetaPage($"page_{Guid.NewGuid():N}", "Tienda", "page_token", $"ig_{Guid.NewGuid():N}", "tienda")
        };
        return code;
    }

    private async Task<List<Channel>> ActiveChannels(Guid tenantId)
    {
        using var scope = _fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        return await db.Channels.IgnoreQueryFilters()
            .Where(c => c.TenantId == tenantId && c.Status == ChannelStatus.Active).ToListAsync();
    }

    [Fact]
    public async Task One_channel_plan_asks_which_channel_and_connects_only_that_one()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId, MetaSettings);
        var code = SeedPage();
        var pageId = _fixture.Meta.PagesByCode[code][0].Id;

        var first = await (await client.PostAsJsonAsync("/api/meta/connect", new { code }))
            .Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("choose_channel", first.GetProperty("status").GetString());
        Assert.Empty(await ActiveChannels(tenant.Id));

        var second = await client.PostAsJsonAsync("/api/meta/connect/select", new { pageId, only = "Instagram" });
        second.EnsureSuccessStatusCode();
        var result = await second.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("connected", result.GetProperty("status").GetString());

        var channel = Assert.Single(await ActiveChannels(tenant.Id));
        Assert.Equal(ChannelType.Instagram, channel.Type);
    }

    [Fact]
    public async Task Full_plan_rejects_a_new_page()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId, MetaSettings);
        (await client.PostAsJsonAsync("/api/channels/whatsapp",
            new { phoneNumberId = $"pn_{Guid.NewGuid():N}", accessToken = "tok" })).EnsureSuccessStatusCode();

        var response = await client.PostAsJsonAsync("/api/meta/connect", new { code = SeedPage() });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("limite_canales", body.GetProperty("code").GetString());
        Assert.Single(await ActiveChannels(tenant.Id));
    }

    [Fact]
    public async Task Trial_cannot_start_facebook_login()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Trial, trialEndsAt: DateTime.UtcNow.AddDays(5));
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId, MetaSettings);

        var response = await client.PostAsJsonAsync("/api/meta/connect", new { code = SeedPage() });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("plan_en_prueba", body.GetProperty("code").GetString());
    }
}
```

- [ ] **Step 2: Verificar que fallan**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~MetaChannelLimitTests"`
Expected: FAIL (la primera conecta los dos canales con status `connected`).

- [ ] **Step 3: Contrato**

En `MetaContracts.cs`, reemplazar la línea de `SelectPageAsync` de `IMetaConnectService` por:

```csharp
    /// <summary><paramref name="only"/>: canal elegido cuando el plan no deja conectar Messenger e Instagram juntos.</summary>
    Task<MetaConnectResult> SelectPageAsync(Guid tenantId, string pageId, ChatOmnicanal.Domain.Enums.ChannelType? only = null, CancellationToken ct = default);
```

- [ ] **Step 4: `MetaConnectService`**

1. Agregar `using ChatOmnicanal.Application.Plans;`, el campo `private readonly IPlanEntitlementsService _plans;`, el parámetro `IPlanEntitlementsService plans` al final del constructor y `_plans = plans;`.

2. Al principio de `ConnectWithCodeAsync`, antes del bloque `try`:

```csharp
        // Prueba o negocio suspendido: se corta antes de hablar con Meta
        await _plans.EnsureCanConnectChannelsAsync(tenantId, 0, ct);
```

3. En `ConnectWithCodeAsync`, la línea `return await ConnectPageAsync(tenantId, pages[0], metaUserId, ct);` pasa a:

```csharp
            return await ConnectPageAsync(tenantId, pages[0], metaUserId, only: null, ct);
```

4. Reemplazar `SelectPageAsync` completo por:

```csharp
    public async Task<MetaConnectResult> SelectPageAsync(Guid tenantId, string pageId, ChannelType? only = null, CancellationToken ct = default)
    {
        if (!_cache.TryGetValue(PendingKey(tenantId), out PendingConnection? pending) || pending is null)
            throw new MetaConnectException("La conexión con Facebook venció. Volvé a tocar \"Conectar con Facebook\".");

        var page = pending.Pages.FirstOrDefault(p => p.Id == pageId)
            ?? throw new MetaConnectException("Esa Página no está entre las que compartiste con PentaBot.");

        var result = await ConnectPageAsync(tenantId, page, pending.MetaUserId, only, ct);
        if (result.Status != "choose_channel")
            _cache.Remove(PendingKey(tenantId));
        return result;
    }
```

5. En `ConnectPageAsync`, cambiar la firma a:

```csharp
    private async Task<MetaConnectResult> ConnectPageAsync(Guid tenantId, MetaPage page, string metaUserId, ChannelType? only, CancellationToken ct)
```

6. En `ConnectPageAsync`, después del `if (takenByOther) throw ...;` y **antes** del `try { await _graph.SubscribePageAsync(...) }`, insertar:

```csharp
        await _plans.EnsureCanConnectChannelsAsync(tenantId, 0, ct);

        // Qué canales trae la Página y cuántos lugares le quedan al plan
        var wanted = new List<ChannelType> { ChannelType.Messenger };
        if (page.InstagramId != null) wanted.Add(ChannelType.Instagram);

        var alreadyActive = await _db.Channels
            .Where(c => c.TenantId == tenantId && c.Status == ChannelStatus.Active)
            .Select(c => c.Type)
            .ToListAsync(ct);
        var newTypes = wanted.Where(t => !alreadyActive.Contains(t)).ToList();
        var plan = await _plans.GetAsync(tenantId, ct);
        var free = Math.Max(0, plan.MaxChannels - plan.ActiveChannels);

        if (newTypes.Count > free)
        {
            if (free == 0)
            {
                // Sin lugar: solo se reconecta lo que ya tenía; si no tenía nada de esta Página, se rechaza
                if (!wanted.Any(alreadyActive.Contains))
                    await _plans.EnsureCanConnectChannelsAsync(tenantId, newTypes.Count, ct); // lanza limite_canales
                wanted = wanted.Where(alreadyActive.Contains).ToList();
            }
            else if (only is null || !newTypes.Contains(only.Value))
            {
                // Le queda un lugar y la Página trae dos canales: que el cliente elija
                _cache.Set(PendingKey(tenantId), new PendingConnection(metaUserId, new[] { page }), PendingTtl);
                return new MetaConnectResult("choose_channel", Array.Empty<ChannelDto>(),
                    new[] { new MetaPageOption(page.Id, page.Name, page.InstagramUsername) });
            }
            else
            {
                wanted = wanted.Where(t => alreadyActive.Contains(t) || t == only.Value).ToList();
            }
        }
```

7. Reemplazar el bloque que arma `connected` (desde `var connected = new List<Channel>` hasta el cierre del `if (page.InstagramId != null) { ... }`) por:

```csharp
        var connected = new List<Channel>();
        if (wanted.Contains(ChannelType.Messenger))
        {
            connected.Add(await UpsertAsync(tenantId, ChannelType.Messenger, c =>
            {
                c.PageId = page.Id;
                c.IgUserId = null;
                c.DisplayName = page.Name;
            }, page.AccessToken, metaUserId, ct));
        }

        if (wanted.Contains(ChannelType.Instagram))
        {
            connected.Add(await UpsertAsync(tenantId, ChannelType.Instagram, c =>
            {
                c.IgUserId = page.InstagramId!;
                c.PageId = page.Id;
                c.DisplayName = page.InstagramUsername != null ? $"@{page.InstagramUsername}" : page.Name;
            }, page.AccessToken, metaUserId, ct));
        }
```

- [ ] **Step 5: Controlador**

En `MetaController.cs`:
- En `SelectPage`, la llamada pasa a `await _connect.SelectPageAsync(_currentTenant.TenantId, request.PageId, request.Only, ct)`.
- Reemplazar el record del final:

```csharp
public record MetaSelectPageRequest(string PageId, ChatOmnicanal.Domain.Enums.ChannelType? Only = null);
```

- [ ] **Step 6: Buscar otros llamadores**

Run: `grep -rn "SelectPageAsync" API/src API/tests`
Expected: solo `MetaContracts.cs`, `MetaConnectService.cs` y `MetaController.cs`. Si aparece otro, pasarle `only: null`.

- [ ] **Step 7: Correr las pruebas de Meta (nuevas y viejas)**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~MetaChannelLimitTests|FullyQualifiedName~MetaIntegrationTests"`
Expected: PASS. Las viejas usan negocios `Pro` (Task 2), así que siguen conectando los dos canales.

- [ ] **Step 8: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): con un solo lugar libre, Facebook Login pregunta Messenger o Instagram"
```

---

### Task 7: Límite de agentes

**Files:**
- Modify: `API/src/ChatOmnicanal.Infrastructure/Services/MembershipService.cs` (constructor + `InviteAsync`)
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/AgentLimitTests.cs`

- [ ] **Step 1: Escribir la prueba que falla**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/AgentLimitTests.cs
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class AgentLimitTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public AgentLimitTests(DatabaseFixture fixture) => _fixture = fixture;

    private static object Invite() => new { email = $"a_{Guid.NewGuid():N}@test.com" };

    [Fact]
    public async Task Basic_plan_allows_owner_plus_one_and_blocks_the_next()
    {
        var (owner, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic); // MaxAgents = 2
        var client = _fixture.CreateAuthenticatedClient(owner.ClerkId);

        (await client.PostAsJsonAsync("/api/memberships/invite", Invite())).EnsureSuccessStatusCode();

        var blocked = await client.PostAsJsonAsync("/api/memberships/invite", Invite());
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        var body = await blocked.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("limite_agentes", body.GetProperty("code").GetString());
    }

    [Fact]
    public async Task Reinviting_a_pending_email_is_allowed_at_the_limit()
    {
        var (owner, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(owner.ClerkId);
        var invite = Invite();

        (await client.PostAsJsonAsync("/api/memberships/invite", invite)).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/api/memberships/invite", invite)).EnsureSuccessStatusCode();
    }
}
```

- [ ] **Step 2: Verificar que falla**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~AgentLimitTests"`
Expected: FAIL en la primera (la segunda invitación devuelve 200).

- [ ] **Step 3: Implementación**

En `MembershipService.cs`: agregar `private readonly ChatOmnicanal.Application.Plans.IPlanEntitlementsService _plans;`, sumar el parámetro al final del constructor y asignarlo.

En `InviteAsync`, después de `email = Invitation.NormalizeEmail(email);`, insertar:

```csharp
        // Reinvitar a alguien que ya está pendiente no ocupa un lugar nuevo
        var alreadyPending = await _db.Invitations
            .AnyAsync(i => i.TenantId == tenantId && i.Email == email && i.AcceptedAt == null, ct);
        if (!alreadyPending)
            await _plans.EnsureCanInviteAsync(tenantId, ct);
```

- [ ] **Step 4: Correr las pruebas de invitaciones**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~AgentLimitTests|FullyQualifiedName~OnboardingAndInvitationsTests"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): invitar agentes respeta el máximo del plan"
```

---

### Task 8: Límites de la simulación

**Files:**
- Modify: `API/src/ChatOmnicanal.API/Controllers/BotSimulateController.cs`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/SimulationLimitTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/SimulationLimitTests.cs
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class SimulationLimitTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public SimulationLimitTests(DatabaseFixture fixture) => _fixture = fixture;

    private static object Ask() => new { userMessage = "¿Qué horarios tienen?", history = (object?)null };

    private async Task SeedSimulationsToday(Guid tenantId, int count)
    {
        using var scope = _fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        for (var i = 0; i < count; i++)
            db.UsageEvents.Add(new UsageEvent { TenantId = tenantId, EventType = "bot_response", InputTokens = 1, OutputTokens = 1 });
        await db.SaveChangesAsync();
    }

    private static async Task<string?> CodeOf(HttpResponseMessage r) =>
        (await r.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString();

    [Fact]
    public async Task Trial_can_simulate_until_the_daily_limit()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Trial, trialEndsAt: DateTime.UtcNow.AddDays(10));
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        await SeedSimulationsToday(tenant.Id, 29);
        (await client.PostAsJsonAsync("/api/bot/simulate", Ask())).EnsureSuccessStatusCode(); // la 30

        var blocked = await client.PostAsJsonAsync("/api/bot/simulate", Ask());
        Assert.Equal(HttpStatusCode.TooManyRequests, blocked.StatusCode);
        Assert.Equal("limite_simulacion_diaria", await CodeOf(blocked));
    }

    [Fact]
    public async Task Expired_trial_cannot_simulate()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Trial, trialEndsAt: DateTime.UtcNow.AddDays(-1));
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        var response = await client.PostAsJsonAsync("/api/bot/simulate", Ask());
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("prueba_vencida", await CodeOf(response));
    }

    [Fact]
    public async Task Suspended_business_cannot_simulate()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Pro, TenantStatus.Suspended);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        var response = await client.PostAsJsonAsync("/api/bot/simulate", Ask());
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Equal("negocio_suspendido", await CodeOf(response));
    }

    [Fact]
    public async Task Paid_plan_has_no_daily_limit()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        await SeedSimulationsToday(tenant.Id, 100);
        (await client.PostAsJsonAsync("/api/bot/simulate", Ask())).EnsureSuccessStatusCode();
    }
}
```

- [ ] **Step 2: Verificar que fallan**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~SimulationLimitTests"`
Expected: FAIL en las tres primeras.

- [ ] **Step 3: Implementación**

En `BotSimulateController.cs`:
- Agregar `using ChatOmnicanal.Application.Plans;`, el campo `private readonly IPlanEntitlementsService _plans;`, el parámetro `IPlanEntitlementsService plans` al final del constructor y `_plans = plans;`.
- En `Simulate`, después de `if (!_currentTenant.IsAuthenticated) return Unauthorized();`:

```csharp
        // Lanza PlanLimitException (403/429 con código) si la prueba venció, está suspendido o llegó al tope del día
        await _plans.EnsureCanSimulateAsync(_currentTenant.TenantId, ct);
```

- [ ] **Step 4: Correr las pruebas de simulación (nuevas y viejas)**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~SimulationLimitTests|FullyQualifiedName~BotSimulate"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): tope diario de simulación en la prueba y bloqueo si venció o está suspendido"
```

---

### Task 9: El bot no responde si el negocio no está activo

**Files:**
- Modify: `API/src/ChatOmnicanal.Infrastructure/Conversations/ConversationStateRouter.cs`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/BotPausedTests.cs`

- [ ] **Step 1: Escribir la prueba que falla**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/BotPausedTests.cs
using ChatOmnicanal.Application.Channels;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class BotPausedTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public BotPausedTests(DatabaseFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task Suspended_business_keeps_the_message_in_queue_without_bot_reply()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Pro, TenantStatus.Suspended);

        using var scope = _fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var processor = scope.ServiceProvider.GetRequiredService<IMessageProcessingService>();

        var channel = new Channel
        {
            TenantId = tenant.Id,
            Type = ChannelType.WhatsApp,
            Status = ChannelStatus.Active,
            PhoneNumberId = $"pn_{Guid.NewGuid():N}",
            EncryptedAccessToken = "test_token"
        };
        db.Channels.Add(channel);
        await db.SaveChangesAsync();

        await processor.ProcessAsync(new InboundMessage(
            ChannelType: ChannelType.WhatsApp,
            ChannelExternalId: channel.PhoneNumberId,
            MessageExternalId: $"wamid_{Guid.NewGuid():N}",
            ContactExternalId: "5491100001111",
            ContactName: "Cliente",
            Content: "Hola, ¿tienen stock?",
            ReceivedAt: DateTime.UtcNow,
            ReferralJson: null));

        var conversation = await db.Conversations.IgnoreQueryFilters()
            .Include(c => c.Messages)
            .SingleAsync(c => c.ChannelId == channel.Id);

        Assert.Equal(ConversationStatus.InQueue, conversation.Status);
        Assert.Single(conversation.Messages); // solo el mensaje del cliente
        Assert.DoesNotContain(conversation.Messages, m => m.Author == MessageAuthor.Bot);
    }
}
```

- [ ] **Step 2: Verificar que falla**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~BotPausedTests"`
Expected: FAIL (`Expected: InQueue, Actual: Bot`).

- [ ] **Step 3: Implementación**

En `ConversationStateRouter.cs`:
- Agregar `using ChatOmnicanal.Application.Plans;`, el campo `private readonly IPlanEntitlementsService _plans;`, el parámetro `IPlanEntitlementsService plans` al final del constructor y `_plans = plans;`.
- En `RouteInboundMessageAsync`, después de `await _realtimeNotification.NotifyMessageReceivedAsync(...)` y antes del `switch`, insertar:

```csharp
        // Negocio suspendido, cancelado o en prueba: el mensaje queda en la bandeja para una persona, sin bot
        if (conversation.Status is ConversationStatus.Bot or ConversationStatus.Closed
            && !await _plans.IsBotEnabledAsync(conversation.TenantId, ct))
        {
            conversation.TransitionToQueue();
            await _db.SaveChangesAsync(ct);
            await _realtimeNotification.NotifyConversationStatusChangedAsync(conversation.TenantId, conversation.Id, conversation.Status, ct);
            _logger.LogInformation("Tenant {TenantId} has the bot disabled by plan/status; conversation {Id} queued.", conversation.TenantId, conversation.Id);
            return;
        }
```

- [ ] **Step 4: Correr las pruebas de ruteo**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~BotPausedTests|FullyQualifiedName~ConversationStateRouter|FullyQualifiedName~WebhookTests"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): con el negocio suspendido el bot no responde y la conversación queda en la bandeja"
```

---

### Task 10: Etiqueta de anuncio solo en planes que la incluyen

**Files:**
- Modify: `API/src/ChatOmnicanal.Infrastructure/Conversations/ConversationService.cs`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Plans/AdTaggingTests.cs`

- [ ] **Step 1: Escribir la prueba que falla**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Plans/AdTaggingTests.cs
using System.Net.Http.Json;
using System.Text.Json;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Plans;

public class AdTaggingTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public AdTaggingTests(DatabaseFixture fixture) => _fixture = fixture;

    private async Task<Guid> SeedAdConversation(Guid tenantId)
    {
        using var scope = _fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var channel = new Channel { TenantId = tenantId, Type = ChannelType.WhatsApp, Status = ChannelStatus.Active, PhoneNumberId = $"pn_{Guid.NewGuid():N}" };
        var contact = new Contact { TenantId = tenantId, ChannelType = ChannelType.WhatsApp, ExternalId = $"549{Random.Shared.Next(10000000, 99999999)}" };
        db.Channels.Add(channel);
        db.Contacts.Add(contact);
        var conversation = new Conversation
        {
            TenantId = tenantId,
            ChannelId = channel.Id,
            ContactId = contact.Id,
            ReferralJson = "{\"source_type\":\"ad\",\"headline\":\"Promo\"}"
        };
        db.Conversations.Add(conversation);
        await db.SaveChangesAsync();
        return conversation.Id;
    }

    private async Task<JsonElement> Detail(Guid tenantId, string clerkId, Guid conversationId)
    {
        var client = _fixture.CreateAuthenticatedClient(clerkId);
        return await client.GetFromJsonAsync<JsonElement>($"/api/conversations/{conversationId}");
    }

    [Fact]
    public async Task One_channel_plan_hides_the_ad_referral()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var id = await SeedAdConversation(tenant.Id);

        var detail = await Detail(tenant.Id, user.ClerkId, id);
        Assert.Equal(JsonValueKind.Null, detail.GetProperty("referralJson").ValueKind);
    }

    [Fact]
    public async Task Full_plan_shows_the_ad_referral()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Pro);
        var id = await SeedAdConversation(tenant.Id);

        var detail = await Detail(tenant.Id, user.ClerkId, id);
        Assert.Contains("Promo", detail.GetProperty("referralJson").GetString());
    }
}
```

- [ ] **Step 2: Verificar que falla**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~AdTaggingTests"`
Expected: FAIL en `One_channel_plan_hides_the_ad_referral`.

- [ ] **Step 3: Implementación**

En `ConversationService.cs`:
- Agregar `using ChatOmnicanal.Application.Plans;`, el campo `private readonly IPlanEntitlementsService _plans;`, el parámetro `IPlanEntitlementsService plans` al final del constructor y `_plans = plans;`.
- Agregar este método privado al final de la clase:

```csharp
    /// <summary>El dato del anuncio se guarda siempre; solo se muestra si el plan incluye el etiquetado.</summary>
    private async Task<string?> VisibleReferralAsync(Guid tenantId, string? referralJson, CancellationToken ct) =>
        referralJson is not null && await _plans.IsAdTaggingEnabledAsync(tenantId, ct) ? referralJson : null;
```

- En `GetConversationsAsync`, antes de `var utcNow = DateTime.UtcNow;`, agregar:

```csharp
        var showReferral = await _plans.IsAdTaggingEnabledAsync(tenantId, ct);
```

  y en el `new ConversationDto(...)` de ese método reemplazar el argumento `c.ReferralJson,` por `showReferral ? c.ReferralJson : null,`.
- En los otros cuatro lugares donde se pasa `conversation.ReferralJson` (detalle y los tres `dto` que se notifican por SignalR: líneas ~123, ~157, ~186, ~215), reemplazar `conversation.ReferralJson` por `await VisibleReferralAsync(tenantId, conversation.ReferralJson, ct)`. Todos esos métodos ya son `async` y reciben `tenantId`.

- [ ] **Step 4: Correr las pruebas de conversaciones**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~AdTaggingTests|FullyQualifiedName~ConversationsControllerTests|FullyQualifiedName~ChatHubTests"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(planes): la etiqueta de anuncio se muestra solo en el Pack completo"
```

---

### Task 11: Admin — editar los planes

**Files:**
- Create: `API/src/ChatOmnicanal.Application/Plans/IPlanDefinitionService.cs`
- Create: `API/src/ChatOmnicanal.Infrastructure/Plans/PlanDefinitionService.cs`
- Create: `API/src/ChatOmnicanal.API/Controllers/AdminPlansController.cs`
- Modify: `API/src/ChatOmnicanal.Infrastructure/DependencyInjection.cs`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Admin/AdminPlansControllerTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Admin/AdminPlansControllerTests.cs
using System.Net;
using System.Net.Http.Json;
using ChatOmnicanal.Application.Plans;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Admin;

public class AdminPlansControllerTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    private readonly HttpClient _admin;

    public AdminPlansControllerTests(DatabaseFixture fixture)
    {
        _fixture = fixture;
        _admin = fixture.CreateSuperAdminClient();
    }

    [Fact]
    public async Task Lists_the_three_plans_in_order()
    {
        var plans = await _admin.GetFromJsonAsync<List<PlanDefinitionDto>>("/api/admin/plans");
        Assert.Equal(new[] { TenantPlan.Trial, TenantPlan.Basic, TenantPlan.Pro }, plans!.Select(p => p.Plan));
    }

    [Fact]
    public async Task Updating_a_plan_changes_limits_and_is_audited()
    {
        var request = new UpdatePlanDefinitionRequest(
            DisplayName: "Un canal", MonthlyPriceUsd: 55m, IncludedChannels: 1, ExtraChannelPriceUsd: 30m,
            MonthlyConversationQuota: 600, MaxAgents: 2, AdTaggingEnabled: false, DailySimulationLimit: null, TrialDays: null);

        var response = await _admin.PutAsJsonAsync("/api/admin/plans/Basic", request);
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

        using var scope = _fixture.Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var basic = await db.PlanDefinitions.AsNoTracking().SingleAsync(p => p.Plan == TenantPlan.Basic);
        Assert.Equal(55m, basic.MonthlyPriceUsd);
        Assert.Equal(600, basic.MonthlyConversationQuota);
        Assert.True(await db.AdminAuditLogs.AnyAsync(a => a.Action == AdminAction.PlanUpdated));

        // dejar el valor original para no afectar otras pruebas
        await _admin.PutAsJsonAsync("/api/admin/plans/Basic", request with { MonthlyPriceUsd = 50m, MonthlyConversationQuota = 500 });
    }

    [Fact]
    public async Task Rejects_invalid_values()
    {
        var request = new UpdatePlanDefinitionRequest(
            DisplayName: "", MonthlyPriceUsd: -1m, IncludedChannels: 4, ExtraChannelPriceUsd: null,
            MonthlyConversationQuota: 0, MaxAgents: 0, AdTaggingEnabled: false, DailySimulationLimit: null, TrialDays: null);

        var response = await _admin.PutAsJsonAsync("/api/admin/plans/Pro", request);
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Tenant_user_cannot_edit_plans()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync();
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        var response = await client.GetAsync("/api/admin/plans");
        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
    }
}
```

- [ ] **Step 2: Verificar que no compila**

Run: `dotnet build API/ChatOmnicanal.sln -v q`
Expected: error `The type or namespace name 'PlanDefinitionDto' could not be found`.

- [ ] **Step 3: Contrato**

```csharp
// API/src/ChatOmnicanal.Application/Plans/IPlanDefinitionService.cs
using ChatOmnicanal.Domain.Enums;

namespace ChatOmnicanal.Application.Plans;

public record PlanDefinitionDto(
    TenantPlan Plan,
    string DisplayName,
    decimal MonthlyPriceUsd,
    int IncludedChannels,
    decimal? ExtraChannelPriceUsd,
    int MonthlyConversationQuota,
    int MaxAgents,
    bool AdTaggingEnabled,
    int? DailySimulationLimit,
    int? TrialDays,
    DateTime UpdatedAt);

public record UpdatePlanDefinitionRequest(
    string DisplayName,
    decimal MonthlyPriceUsd,
    int IncludedChannels,
    decimal? ExtraChannelPriceUsd,
    int MonthlyConversationQuota,
    int MaxAgents,
    bool AdTaggingEnabled,
    int? DailySimulationLimit,
    int? TrialDays);

public interface IPlanDefinitionService
{
    Task<IReadOnlyList<PlanDefinitionDto>> GetAllAsync(CancellationToken ct = default);

    /// <summary>Lanza ArgumentException si algún valor es inválido.</summary>
    Task UpdateAsync(TenantPlan plan, UpdatePlanDefinitionRequest request,
        string adminUserId, string? ipAddress, CancellationToken ct = default);
}
```

- [ ] **Step 4: Implementación**

```csharp
// API/src/ChatOmnicanal.Infrastructure/Plans/PlanDefinitionService.cs
using ChatOmnicanal.Application.Common.Interfaces;
using ChatOmnicanal.Application.Plans;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using Microsoft.EntityFrameworkCore;

namespace ChatOmnicanal.Infrastructure.Plans;

public class PlanDefinitionService : IPlanDefinitionService
{
    private static readonly TenantPlan[] Order = { TenantPlan.Trial, TenantPlan.Basic, TenantPlan.Pro };

    private readonly IApplicationDbContext _db;

    public PlanDefinitionService(IApplicationDbContext db) => _db = db;

    public async Task<IReadOnlyList<PlanDefinitionDto>> GetAllAsync(CancellationToken ct = default)
    {
        var plans = await _db.PlanDefinitions.AsNoTracking().ToListAsync(ct);
        return plans
            .OrderBy(p => Array.IndexOf(Order, p.Plan))
            .Select(p => new PlanDefinitionDto(p.Plan, p.DisplayName, p.MonthlyPriceUsd, p.IncludedChannels,
                p.ExtraChannelPriceUsd, p.MonthlyConversationQuota, p.MaxAgents, p.AdTaggingEnabled,
                p.DailySimulationLimit, p.TrialDays, p.UpdatedAt))
            .ToList();
    }

    public async Task UpdateAsync(TenantPlan plan, UpdatePlanDefinitionRequest r,
        string adminUserId, string? ipAddress, CancellationToken ct = default)
    {
        Validate(plan, r);

        var entity = await _db.PlanDefinitions.FirstOrDefaultAsync(p => p.Plan == plan, ct)
            ?? throw new KeyNotFoundException($"Plan {plan} not found");

        entity.DisplayName = r.DisplayName.Trim();
        entity.MonthlyPriceUsd = r.MonthlyPriceUsd;
        entity.IncludedChannels = r.IncludedChannels;
        entity.ExtraChannelPriceUsd = r.ExtraChannelPriceUsd;
        entity.MonthlyConversationQuota = r.MonthlyConversationQuota;
        entity.MaxAgents = r.MaxAgents;
        entity.AdTaggingEnabled = r.AdTaggingEnabled;
        entity.DailySimulationLimit = r.DailySimulationLimit;
        entity.TrialDays = plan == TenantPlan.Trial ? r.TrialDays : null;
        entity.UpdatedAt = DateTime.UtcNow;

        _db.AdminAuditLogs.Add(new AdminAuditLog
        {
            AdminUserId = adminUserId,
            Action = AdminAction.PlanUpdated,
            Details = $"Plan={plan}, Precio={r.MonthlyPriceUsd}, Canales={r.IncludedChannels}, Cupo={r.MonthlyConversationQuota}, " +
                      $"Agentes={r.MaxAgents}, Anuncios={r.AdTaggingEnabled}, SimDiaria={r.DailySimulationLimit}, DiasPrueba={r.TrialDays}",
            IpAddress = ipAddress
        });

        await _db.SaveChangesAsync(ct);
    }

    private static void Validate(TenantPlan plan, UpdatePlanDefinitionRequest r)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(r.DisplayName)) errors.Add("El nombre es obligatorio.");
        if (r.MonthlyPriceUsd < 0) errors.Add("El precio no puede ser negativo.");
        if (r.IncludedChannels is < 0 or > 3) errors.Add("Los canales incluidos van de 0 a 3.");
        if (r.ExtraChannelPriceUsd < 0) errors.Add("El precio del canal extra no puede ser negativo.");
        if (r.MonthlyConversationQuota < 0) errors.Add("El cupo no puede ser negativo.");
        if (r.MaxAgents < 1) errors.Add("Tiene que permitir al menos 1 persona (el dueño).");
        if (r.DailySimulationLimit < 1) errors.Add("El tope de simulación tiene que ser al menos 1, o vacío para sin tope.");
        if (plan == TenantPlan.Trial && (r.TrialDays is null or < 1)) errors.Add("La prueba tiene que durar al menos 1 día.");
        if (errors.Count > 0) throw new ArgumentException(string.Join(" ", errors));
    }
}
```

- [ ] **Step 5: Controlador**

```csharp
// API/src/ChatOmnicanal.API/Controllers/AdminPlansController.cs
using ChatOmnicanal.Application.Plans;
using ChatOmnicanal.Domain.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ChatOmnicanal.API.Controllers;

[ApiController]
[Route("api/admin/plans")]
[Authorize(Policy = "SuperAdmin")]
public class AdminPlansController : ControllerBase
{
    private readonly IPlanDefinitionService _plans;

    public AdminPlansController(IPlanDefinitionService plans) => _plans = plans;

    private string AdminId => User.FindFirst("sub")?.Value ?? "unknown";
    private string? ClientIp => HttpContext.Connection.RemoteIpAddress?.ToString();

    [HttpGet]
    public async Task<ActionResult<IReadOnlyList<PlanDefinitionDto>>> GetAll(CancellationToken ct = default) =>
        Ok(await _plans.GetAllAsync(ct));

    [HttpPut("{plan}")]
    public async Task<IActionResult> Update(TenantPlan plan, [FromBody] UpdatePlanDefinitionRequest request, CancellationToken ct = default)
    {
        try
        {
            await _plans.UpdateAsync(plan, request, AdminId, ClientIp, ct);
            return NoContent();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (KeyNotFoundException)
        {
            return NotFound();
        }
    }
}
```

- [ ] **Step 6: Registrar el servicio**

En `DependencyInjection.cs`, debajo del registro de `IPlanEntitlementsService`:

```csharp
        services.AddScoped<ChatOmnicanal.Application.Plans.IPlanDefinitionService, Plans.PlanDefinitionService>();
```

- [ ] **Step 7: Correr las pruebas**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~AdminPlansControllerTests"`
Expected: PASS (4 pruebas).

- [ ] **Step 8: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(admin): editar los valores de los planes, con auditoría"
```

---

### Task 12: Admin — plan, prueba, extras y cupo del mes en cada negocio

**Files:**
- Modify: `API/src/ChatOmnicanal.Application/Admin/DTOs/TenantAdminDto.cs`
- Modify: `API/src/ChatOmnicanal.Application/Admin/DTOs/UpdateTenantConfigRequest.cs`
- Modify: `API/src/ChatOmnicanal.Infrastructure/Admin/TenantAdminService.cs`
- Test: `API/tests/ChatOmnicanal.Integration.Tests/Admin/AdminTenantPlanTests.cs`

- [ ] **Step 1: Escribir las pruebas que fallan**

```csharp
// API/tests/ChatOmnicanal.Integration.Tests/Admin/AdminTenantPlanTests.cs
using System.Net;
using System.Net.Http.Json;
using ChatOmnicanal.Application.Admin.DTOs;
using ChatOmnicanal.Domain.Entities;
using ChatOmnicanal.Domain.Enums;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.Admin;

public class AdminTenantPlanTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    private readonly HttpClient _admin;

    public AdminTenantPlanTests(DatabaseFixture fixture)
    {
        _fixture = fixture;
        _admin = fixture.CreateSuperAdminClient();
    }

    [Fact]
    public async Task Detail_shows_plan_name_and_monthly_usage_against_quota()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        using (var scope = _fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.UsageEvents.Add(new UsageEvent { TenantId = tenant.Id, ConversationId = Guid.NewGuid(), EventType = "bot_response" });
            db.UsageEvents.Add(new UsageEvent { TenantId = tenant.Id, ConversationId = Guid.NewGuid(), EventType = "bot_response" });
            await db.SaveChangesAsync();
        }

        var dto = await _admin.GetFromJsonAsync<TenantAdminDto>($"/api/admin/tenants/{tenant.Id}");

        Assert.Equal("Un canal", dto!.PlanName);
        Assert.Equal(2, dto.ConversationsThisMonth);
        Assert.Equal(500, dto.EffectiveQuota);
        Assert.False(dto.IsNearQuota);
    }

    [Fact]
    public async Task Config_update_saves_trial_end_and_extra_channels()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Trial, trialEndsAt: DateTime.UtcNow.AddDays(2));
        var newEnd = DateTime.UtcNow.AddDays(9);

        var response = await _admin.PutAsJsonAsync($"/api/admin/tenants/{tenant.Id}/config",
            new UpdateTenantConfigRequest(TenantPlan.Trial, TenantStatus.Active, null, "extendida", newEnd, 0));
        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);

        var dto = await _admin.GetFromJsonAsync<TenantAdminDto>($"/api/admin/tenants/{tenant.Id}");
        Assert.Equal(newEnd, dto!.TrialEndsAt!.Value, TimeSpan.FromSeconds(1));
        Assert.Equal("extendida", dto.InternalNotes);
        Assert.Null(dto.EffectiveQuota); // la prueba no tiene cupo

        (await _admin.PutAsJsonAsync($"/api/admin/tenants/{tenant.Id}/config",
            new UpdateTenantConfigRequest(TenantPlan.Basic, TenantStatus.Active, null, null, null, 1))).EnsureSuccessStatusCode();
        dto = await _admin.GetFromJsonAsync<TenantAdminDto>($"/api/admin/tenants/{tenant.Id}");
        Assert.Equal(1, dto!.ExtraChannels);
    }

    [Fact]
    public async Task Config_rejects_more_than_two_extra_channels()
    {
        var (_, tenant) = await _fixture.SeedUserWithTenantAsync(TenantPlan.Basic);
        var response = await _admin.PutAsJsonAsync($"/api/admin/tenants/{tenant.Id}/config",
            new UpdateTenantConfigRequest(TenantPlan.Basic, TenantStatus.Active, null, null, null, 3));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
    }
}
```

- [ ] **Step 2: Verificar que no compila**

Run: `dotnet build API/ChatOmnicanal.sln -v q`
Expected: error `'TenantAdminDto' does not contain a definition for 'PlanName'`.

- [ ] **Step 3: DTOs**

```csharp
// API/src/ChatOmnicanal.Application/Admin/DTOs/TenantAdminDto.cs
using ChatOmnicanal.Domain.Enums;

namespace ChatOmnicanal.Application.Admin.DTOs;

public record TenantAdminDto(
    Guid Id,
    string Name,
    TenantPlan Plan,
    TenantStatus Status,
    int? ConversationQuota,
    int ActiveChannels,
    int ConversationsLast30Days,
    long TokensLast30Days,
    decimal EstimatedCostUsd,
    decimal TotalPaidUsd,
    bool HasOverduePayment,
    bool IsNearQuota,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    string PlanName,
    DateTime? TrialEndsAt,
    int ExtraChannels,
    string? InternalNotes,
    /// <summary>Conversaciones atendidas por el bot en el mes calendario (UTC).</summary>
    int ConversationsThisMonth,
    /// <summary>Cupo que aplica: override del negocio o el del plan. null en la prueba.</summary>
    int? EffectiveQuota
);
```

```csharp
// API/src/ChatOmnicanal.Application/Admin/DTOs/UpdateTenantConfigRequest.cs
using ChatOmnicanal.Domain.Enums;

namespace ChatOmnicanal.Application.Admin.DTOs;

public record UpdateTenantConfigRequest(
    TenantPlan Plan,
    TenantStatus Status,
    int? ConversationQuota,
    string? InternalNotes,
    DateTime? TrialEndsAt = null,
    int ExtraChannels = 0
);
```

- [ ] **Step 4: `TenantAdminService` — un solo armado del DTO**

1. Agregar este método privado estático al final de la clase:

```csharp
    private static TenantAdminDto BuildDto(Tenant t, PlanDefinition plan, int activeChannels, int convs30,
        long tokens, decimal cost, decimal paid, int convsThisMonth)
    {
        int? effectiveQuota = t.Plan == TenantPlan.Trial ? null : t.ConversationQuota ?? plan.MonthlyConversationQuota;
        return new TenantAdminDto(
            Id: t.Id,
            Name: t.Name,
            Plan: t.Plan,
            Status: t.Status,
            ConversationQuota: t.ConversationQuota,
            ActiveChannels: activeChannels,
            ConversationsLast30Days: convs30,
            TokensLast30Days: tokens,
            EstimatedCostUsd: cost,
            TotalPaidUsd: paid,
            HasOverduePayment: false,
            IsNearQuota: effectiveQuota is > 0 && convsThisMonth >= effectiveQuota.Value * 0.8,
            CreatedAt: t.CreatedAt,
            UpdatedAt: t.UpdatedAt,
            PlanName: plan.DisplayName,
            TrialEndsAt: t.TrialEndsAt,
            ExtraChannels: t.ExtraChannels,
            InternalNotes: t.InternalNotes,
            ConversationsThisMonth: convsThisMonth,
            EffectiveQuota: effectiveQuota);
    }

    private static DateTime MonthStartUtc()
    {
        var now = DateTime.UtcNow;
        return new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
    }
```

2. En `ListTenantsInternalAsync`, después de la consulta de `pricings`, agregar:

```csharp
        var planDefs = await _db.PlanDefinitions.AsNoTracking().ToDictionaryAsync(p => p.Plan, ct);
        var monthStart = MonthStartUtc();
        var monthConvs = await _db.UsageEvents.AsNoTracking()
            .Where(u => tenantIds.Contains(u.TenantId) && u.EventType == "bot_response"
                        && u.ConversationId != null && u.CreatedAt >= monthStart)
            .GroupBy(u => u.TenantId)
            .Select(g => new { TenantId = g.Key, Count = g.Select(u => u.ConversationId).Distinct().Count() })
            .ToListAsync(ct);
```

   y reemplazar el cuerpo del `tenantIds.Select(id => { ... })` por:

```csharp
        var items = tenantIds.Select(id =>
        {
            var t = tenants.First(x => x.Id == id);
            var tokens = tokenStats.FirstOrDefault(x => x.TenantId == id)?.Tokens ?? 0;
            return BuildDto(
                t, planDefs[t.Plan],
                activeChannels: channelCounts.FirstOrDefault(x => x.TenantId == id)?.Count ?? 0,
                convs30: convCounts.FirstOrDefault(x => x.TenantId == id)?.Count ?? 0,
                tokens: tokens,
                cost: Math.Round(tokens / 1_000_000m * avgPrice, 4),
                paid: payments.FirstOrDefault(x => x.TenantId == id)?.Total ?? 0,
                convsThisMonth: monthConvs.FirstOrDefault(x => x.TenantId == id)?.Count ?? 0);
        }).ToList();
```

3. En `GetTenantAsync`, reemplazar desde `var cost = Math.Round(...)` hasta el `return new TenantAdminDto(...);` por:

```csharp
        var cost = Math.Round(tokens / 1_000_000m * avgPrice, 4);
        var plan = await _db.PlanDefinitions.AsNoTracking().FirstAsync(p => p.Plan == tenant.Plan, ct);
        var monthStart = MonthStartUtc();
        var convsThisMonth = await _db.UsageEvents.AsNoTracking()
            .Where(u => u.TenantId == tenantId && u.EventType == "bot_response"
                        && u.ConversationId != null && u.CreatedAt >= monthStart)
            .Select(u => u.ConversationId)
            .Distinct()
            .CountAsync(ct);

        return BuildDto(tenant, plan, activeChannels, convs30, tokens, cost, paid, convsThisMonth);
```

4. En `UpdateTenantConfigAsync`, al principio del método (antes del `FindAsync`):

```csharp
        if (request.ExtraChannels is < 0 or > 2)
            throw new ArgumentException("Los canales extra van de 0 a 2.");
```

   y reemplazar las asignaciones y el audit por:

```csharp
        tenant.Plan = request.Plan;
        tenant.Status = request.Status;
        tenant.ConversationQuota = request.ConversationQuota;
        tenant.InternalNotes = request.InternalNotes;
        tenant.ExtraChannels = request.ExtraChannels;
        tenant.TrialEndsAt = request.TrialEndsAt ?? tenant.TrialEndsAt;
        if (tenant.Plan == TenantPlan.Trial && tenant.TrialEndsAt is null)
        {
            var days = await _db.PlanDefinitions.Where(p => p.Plan == TenantPlan.Trial)
                .Select(p => p.TrialDays).FirstOrDefaultAsync(ct) ?? 14;
            tenant.TrialEndsAt = DateTime.UtcNow.AddDays(days);
        }

        _db.AdminAuditLogs.Add(new AdminAuditLog
        {
            TenantId = tenantId,
            AdminUserId = adminUserId,
            Action = AdminAction.TenantConfigUpdated,
            Details = $"Plan={request.Plan}, Status={request.Status}, Quota={request.ConversationQuota}, " +
                      $"Extras={request.ExtraChannels}, TrialEndsAt={tenant.TrialEndsAt:O}",
            IpAddress = ipAddress
        });
        await _db.SaveChangesAsync(ct);
```

- [ ] **Step 5: El controlador traduce `ArgumentException` a 400**

En `AdminTenantsController.UpdateConfig` ya hay un `try` que mapea `InvalidOperationException` a 404. Agregar un `catch` para `ArgumentException` **antes** del existente (ninguna de las dos hereda de la otra, así que el orden es solo por claridad):

```csharp
        try
        {
            await _service.UpdateTenantConfigAsync(tenantId, request, AdminId, ClientIp, ct);
            return NoContent();
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
        catch (InvalidOperationException)
        {
            return NotFound();
        }
```

- [ ] **Step 6: Correr las pruebas de admin**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests --filter "FullyQualifiedName~Admin"`
Expected: PASS (incluida `PUT_api_admin_tenants_config_updates_tenant`, que compila igual porque los parámetros nuevos tienen default).

- [ ] **Step 7: Suite completa de la API**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests`
Expected: todas pasan (86 originales + las nuevas: 1 + 7 + 3 + 5 + 3 + 2 + 4 + 1 + 2 + 4 + 3 = 121).

- [ ] **Step 8: Commit**

```bash
git -C API add -A
git -C API commit -m "feat(admin): plan, fin de prueba, canales extra y cupo del mes en cada negocio"
```

---

## PARTE B — Web

### Task 13: Tipos, servicios y hooks

**Files:**
- Modify: `WEB/src/types/api.types.ts`
- Create: `WEB/src/services/plan.ts`
- Create: `WEB/src/hooks/usePlan.ts`
- Modify: `WEB/src/services/admin.ts`, `WEB/src/hooks/useAdmin.ts`
- Modify: `WEB/src/services/meta.ts`, `WEB/src/hooks/useMeta.ts`
- Modify: `WEB/src/mocks/handlers.ts`

- [ ] **Step 1: Tipos**

En `api.types.ts`:

1. Agregar al final del archivo:

```ts
// ── Planes ───────────────────────────────────────────────────────────────────

export type PlanCode = "Trial" | "Basic" | "Pro"

/** Lo que devuelve GET /api/me/plan. */
export interface TenantEntitlements {
  plan: PlanCode
  planName: string
  status: string
  isTrial: boolean
  trialEndsAt: string | null
  trialExpired: boolean
  maxChannels: number
  activeChannels: number
  maxAgents: number
  usedAgentSeats: number
  conversationQuota: number
  conversationsThisMonth: number
  adTaggingEnabled: boolean
  dailySimulationLimit: number | null
  simulationsToday: number
  botEnabled: boolean
}

export interface PlanDefinitionDto {
  plan: PlanCode
  displayName: string
  monthlyPriceUsd: number
  includedChannels: number
  extraChannelPriceUsd: number | null
  monthlyConversationQuota: number
  maxAgents: number
  adTaggingEnabled: boolean
  dailySimulationLimit: number | null
  trialDays: number | null
  updatedAt: string
}

export type UpdatePlanDefinitionRequest = Omit<PlanDefinitionDto, "plan" | "updatedAt">
```

2. En `TenantAdminDto`, agregar antes de la llave de cierre:

```ts
  planName: string
  trialEndsAt: string | null
  extraChannels: number
  internalNotes: string | null
  conversationsThisMonth: number
  effectiveQuota: number | null
```

3. En `UpdateTenantConfigRequest`, agregar:

```ts
  trialEndsAt: string | null
  extraChannels: number
```

4. En `MetaConnectResult`, cambiar `status` a:

```ts
  status: "connected" | "select_page" | "no_pages" | "choose_channel"
```

- [ ] **Step 2: Servicio y hook del plan**

```ts
// WEB/src/services/plan.ts
import { apiClient } from "../lib/apiClient"
import type { TenantEntitlements } from "../types/api.types"

export async function getPlan(): Promise<TenantEntitlements> {
  const res = await apiClient.get<TenantEntitlements>("/api/me/plan")
  return res.data
}
```

```ts
// WEB/src/hooks/usePlan.ts
import { useQuery } from "@tanstack/react-query"
import { getPlan } from "../services/plan"

/** Plan y uso del negocio. Si falla, los componentes no muestran avisos ni bloquean (la API igual controla). */
export function usePlan() {
  return useQuery({
    queryKey: ["plan"],
    queryFn: getPlan,
    staleTime: 60_000,
  })
}
```

- [ ] **Step 3: Admin**

En `services/admin.ts`: sumar `PlanDefinitionDto` y `UpdatePlanDefinitionRequest` al `import type`, y agregar dentro de `adminApi`:

```ts
  listPlans: () =>
    apiClient.get<PlanDefinitionDto[]>(`${BASE}/plans`).then((r) => r.data),

  updatePlan: (plan: string, data: UpdatePlanDefinitionRequest) =>
    apiClient.put(`${BASE}/plans/${plan}`, data).then((r) => r.data),
```

En `hooks/useAdmin.ts`: sumar `UpdatePlanDefinitionRequest` al `import type` y agregar:

```ts
// ── Plans ───────────────────────────────────────────────────────────────────

export function useAdminPlans() {
  return useQuery({
    queryKey: ["admin", "plans"],
    queryFn: adminApi.listPlans,
  })
}

export function useUpdateAdminPlan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ plan, data }: { plan: string; data: UpdatePlanDefinitionRequest }) =>
      adminApi.updatePlan(plan, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin", "plans"] })
      qc.invalidateQueries({ queryKey: ["admin", "tenants"] })
    },
  })
}
```

- [ ] **Step 4: Meta con `only`**

En `services/meta.ts`, reemplazar `selectMetaPage` por:

```ts
export async function selectMetaPage(
  pageId: string,
  only?: "Messenger" | "Instagram",
): Promise<MetaConnectResult> {
  const res = await apiClient.post<MetaConnectResult>("/api/meta/connect/select", { pageId, only })
  return res.data
}
```

En `hooks/useMeta.ts`, reemplazar `useSelectMetaPage` por:

```ts
export function useSelectMetaPage() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ pageId, only }: { pageId: string; only?: "Messenger" | "Instagram" }) =>
      selectMetaPage(pageId, only),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["channels-overview"] })
      queryClient.invalidateQueries({ queryKey: ["plan"] })
    },
  })
}
```

y en `useConnectMeta`, cambiar el `onSuccess` para invalidar también `["plan"]`:

```ts
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["channels-overview"] })
      queryClient.invalidateQueries({ queryKey: ["plan"] })
    },
```

- [ ] **Step 5: Mock para la demo**

En `mocks/handlers.ts`, agregar al array de handlers (junto al de `/api/me`):

```ts
  http.get("/api/me/plan", () =>
    HttpResponse.json({
      plan: "Pro",
      planName: "Pack completo",
      status: "Active",
      isTrial: false,
      trialEndsAt: null,
      trialExpired: false,
      maxChannels: 3,
      activeChannels: 1,
      maxAgents: 5,
      usedAgentSeats: 1,
      conversationQuota: 1500,
      conversationsThisMonth: 120,
      adTaggingEnabled: true,
      dailySimulationLimit: null,
      simulationsToday: 0,
      botEnabled: true,
    }),
  ),
```

- [ ] **Step 6: Chequeo de tipos**

Run (en `WEB/`): `npx tsc -b --noEmit`
Expected: errores **solo** en `MetaConnectCard.tsx` (llama a `selectPage.mutateAsync(pageId)` con un string) y en `AdminTenantDetailPage.tsx` (faltan `trialEndsAt`/`extraChannels`). Se arreglan en Tasks 16 y 18. Si aparece otro error, corregirlo acá.

- [ ] **Step 7: Commit**

```bash
git -C WEB add -A
git -C WEB commit -m "feat(planes): tipos, servicios y hooks de planes en el panel"
```

---

### Task 14: Reglas de avisos y mensajes por código (con pruebas)

**Files:**
- Create: `WEB/src/lib/plan.ts`
- Test: `WEB/src/lib/plan.test.ts`

- [ ] **Step 1: Escribir las pruebas que fallan**

```ts
// WEB/src/lib/plan.test.ts
import { describe, expect, it } from "vitest"
import { AxiosError, AxiosHeaders } from "axios"
import { channelBlockReason, inviteBlockReason, planBanner, planErrorMessage, trialDaysLeft } from "./plan"
import type { TenantEntitlements } from "../types/api.types"

const base: TenantEntitlements = {
  plan: "Basic",
  planName: "Un canal",
  status: "Active",
  isTrial: false,
  trialEndsAt: null,
  trialExpired: false,
  maxChannels: 1,
  activeChannels: 0,
  maxAgents: 2,
  usedAgentSeats: 1,
  conversationQuota: 500,
  conversationsThisMonth: 0,
  adTaggingEnabled: false,
  dailySimulationLimit: null,
  simulationsToday: 0,
  botEnabled: true,
}
const now = new Date("2026-12-07T12:00:00Z")

function axiosError(status: number, data: unknown) {
  const headers = new AxiosHeaders()
  return new AxiosError("fail", "ERR", { headers }, null, {
    status, statusText: "", headers, config: { headers }, data,
  })
}

describe("planErrorMessage", () => {
  it("usa el mensaje de la API cuando el código es de plan", () => {
    expect(planErrorMessage(axiosError(403, { code: "limite_canales", message: "Tu plan incluye 1 canal" })))
      .toBe("Tu plan incluye 1 canal")
  })
  it("cae al mensaje por defecto si la API no manda texto", () => {
    expect(planErrorMessage(axiosError(429, { code: "limite_simulacion_diaria" }))).toMatch(/por hoy/)
  })
  it("devuelve null para errores que no son de plan", () => {
    expect(planErrorMessage(axiosError(500, { message: "boom" }))).toBeNull()
    expect(planErrorMessage(new Error("x"))).toBeNull()
  })
})

describe("trialDaysLeft", () => {
  it("redondea hacia arriba y nunca es negativo", () => {
    expect(trialDaysLeft({ ...base, isTrial: true, trialEndsAt: "2026-12-09T00:00:00Z" }, now)).toBe(2)
    expect(trialDaysLeft({ ...base, isTrial: true, trialEndsAt: "2026-12-01T00:00:00Z" }, now)).toBe(0)
    expect(trialDaysLeft(base, now)).toBeNull()
  })
})

describe("planBanner", () => {
  it("sin aviso en un plan sano", () => {
    expect(planBanner({ ...base, conversationsThisMonth: 100 }, now)).toBeNull()
  })
  it("avisa al 80% y al 100% del cupo", () => {
    expect(planBanner({ ...base, conversationsThisMonth: 400 }, now)?.tone).toBe("warning")
    const full = planBanner({ ...base, conversationsThisMonth: 520 }, now)
    expect(full?.tone).toBe("danger")
    expect(full?.text).toMatch(/sigue respondiendo/)
  })
  it("avisa cuando quedan 3 días o menos de prueba, y cuando venció", () => {
    const trial = { ...base, plan: "Trial" as const, isTrial: true, conversationQuota: 0 }
    expect(planBanner({ ...trial, trialEndsAt: "2026-12-20T00:00:00Z" }, now)).toBeNull()
    expect(planBanner({ ...trial, trialEndsAt: "2026-12-09T00:00:00Z" }, now)?.text).toMatch(/2 días/)
    expect(planBanner({ ...trial, trialExpired: true, trialEndsAt: "2026-12-01T00:00:00Z" }, now)?.tone).toBe("danger")
  })
  it("avisa si el negocio está suspendido", () => {
    expect(planBanner({ ...base, status: "Suspended" }, now)?.text).toMatch(/suspendido/)
  })
})

describe("bloqueos", () => {
  it("canales: prueba, suspendido y lleno", () => {
    expect(channelBlockReason({ ...base, isTrial: true })).toMatch(/prueba/)
    expect(channelBlockReason({ ...base, status: "Suspended" })).toMatch(/suspendido/)
    expect(channelBlockReason({ ...base, activeChannels: 1 })).toMatch(/1 canal/)
    expect(channelBlockReason(base)).toBeNull()
  })
  it("agentes: lleno", () => {
    expect(inviteBlockReason({ ...base, usedAgentSeats: 2 })).toMatch(/2 personas/)
    expect(inviteBlockReason(base)).toBeNull()
  })
})
```

- [ ] **Step 2: Verificar que fallan**

Run (en `WEB/`): `npx vitest run src/lib/plan.test.ts`
Expected: FAIL (`Failed to resolve import "./plan"`).

- [ ] **Step 3: Implementación**

```ts
// WEB/src/lib/plan.ts
import { isAxiosError } from "axios"
import type { TenantEntitlements } from "../types/api.types"

/** Mensajes por defecto para los códigos que devuelve la API cuando el plan no permite algo. */
const MESSAGES: Record<string, string> = {
  plan_en_prueba: "Durante la prueba no se pueden conectar canales. Escribinos para activar tu plan.",
  negocio_suspendido: "Tu negocio está suspendido. Escribinos para reactivarlo.",
  limite_canales: "Llegaste al máximo de canales de tu plan.",
  limite_agentes: "Llegaste al máximo de personas de tu plan.",
  prueba_vencida: "Tu prueba terminó. Escribinos para activar tu plan y seguir usando el bot.",
  limite_simulacion_diaria: "Llegaste al máximo de respuestas de prueba por hoy. Mañana podés seguir probando.",
}

/** Si el error es un bloqueo del plan, devuelve el texto para mostrar; si no, null. */
export function planErrorMessage(error: unknown): string | null {
  if (!isAxiosError(error)) return null
  const data = error.response?.data as { code?: string; message?: string } | undefined
  if (!data?.code || !(data.code in MESSAGES)) return null
  return data.message || MESSAGES[data.code]
}

export function trialDaysLeft(e: TenantEntitlements, now = new Date()): number | null {
  if (!e.isTrial || !e.trialEndsAt) return null
  const ms = new Date(e.trialEndsAt).getTime() - now.getTime()
  return Math.max(0, Math.ceil(ms / 86_400_000))
}

export interface PlanBannerInfo {
  tone: "warning" | "danger"
  text: string
}

/** Aviso arriba del panel: suspendido, prueba por vencer o vencida, cupo al 80% o al 100%. */
export function planBanner(e: TenantEntitlements, now = new Date()): PlanBannerInfo | null {
  if (e.status !== "Active") {
    return { tone: "danger", text: "Tu negocio está suspendido: el bot no está respondiendo. Escribinos para reactivarlo." }
  }

  if (e.isTrial) {
    if (e.trialExpired) return { tone: "danger", text: MESSAGES.prueba_vencida }
    const days = trialDaysLeft(e, now)
    if (days !== null && days <= 3) {
      return {
        tone: "warning",
        text: `Tu prueba termina en ${days} ${days === 1 ? "día" : "días"}. Escribinos para activar tu plan.`,
      }
    }
    return null
  }

  if (e.conversationQuota > 0) {
    const used = e.conversationsThisMonth
    const quota = e.conversationQuota
    const ratio = used / quota
    if (ratio >= 1) {
      return {
        tone: "danger",
        text: `Usaste todo el cupo del mes (${used}/${quota} conversaciones). El bot sigue respondiendo; escribinos para ampliar tu plan.`,
      }
    }
    if (ratio >= 0.8) {
      return { tone: "warning", text: `Usaste el ${Math.round(ratio * 100)}% del cupo del mes (${used}/${quota} conversaciones).` }
    }
  }

  return null
}

/** Motivo por el que no se puede conectar un canal NUEVO (reconectar uno existente sí se puede). */
export function channelBlockReason(e: TenantEntitlements): string | null {
  if (e.isTrial) return MESSAGES.plan_en_prueba
  if (e.status !== "Active") return MESSAGES.negocio_suspendido
  if (e.activeChannels >= e.maxChannels) {
    const canales = e.maxChannels === 1 ? "1 canal" : `${e.maxChannels} canales`
    return `Tu plan incluye ${canales} y ya está en uso. Escribinos para sumar otro canal.`
  }
  return null
}

export function inviteBlockReason(e: TenantEntitlements): string | null {
  if (e.usedAgentSeats >= e.maxAgents) {
    return `Tu plan permite ${e.maxAgents} ${e.maxAgents === 1 ? "persona" : "personas"} en el equipo, contando invitaciones pendientes.`
  }
  return null
}
```

- [ ] **Step 4: Correr las pruebas**

Run (en `WEB/`): `npx vitest run`
Expected: PASS (28 previas + 11 nuevas).

- [ ] **Step 5: Commit**

```bash
git -C WEB add -A
git -C WEB commit -m "feat(planes): reglas de avisos y mensajes de bloqueo del plan"
```

---

### Task 15: Panel del cliente — aviso y etiqueta del plan

**Files:**
- Create: `WEB/src/components/layout/PlanBanner.tsx`
- Modify: `WEB/src/components/layout/AppLayout.tsx:17-19`
- Modify: `WEB/src/components/layout/Sidebar.tsx:115-117`

- [ ] **Step 1: Componente del aviso**

```tsx
// WEB/src/components/layout/PlanBanner.tsx
import { AlertTriangle } from "lucide-react"
import { usePlan } from "../../hooks/usePlan"
import { planBanner } from "../../lib/plan"
import { cn } from "../../lib/utils"

/** Aviso arriba del contenido: prueba por vencer o vencida, cupo del mes, negocio suspendido. */
export function PlanBanner() {
  const { data: plan } = usePlan()
  if (!plan) return null
  const banner = planBanner(plan)
  if (!banner) return null

  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 border-b px-4 py-2 text-xs",
        banner.tone === "danger"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
      )}
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span>{banner.text}</span>
    </div>
  )
}
```

- [ ] **Step 2: Ubicarlo en el layout**

En `AppLayout.tsx`, agregar `import { PlanBanner } from "./PlanBanner"` y reemplazar:

```tsx
        <main className="flex flex-1 overflow-hidden">
          <Outlet />
        </main>
```

por:

```tsx
        <main className="flex flex-1 flex-col overflow-hidden">
          <PlanBanner />
          <div className="flex flex-1 overflow-hidden">
            <Outlet />
          </div>
        </main>
```

- [ ] **Step 3: Etiqueta del plan en la barra lateral**

En `Sidebar.tsx`: agregar `import { usePlan } from "../../hooks/usePlan"` y `import { trialDaysLeft } from "../../lib/plan"`. Debajo de `const { data: me } = useMe()` agregar:

```tsx
  const { data: plan } = usePlan()
  const daysLeft = plan ? trialDaysLeft(plan) : null
  const planLabel = plan
    ? plan.isTrial
      ? plan.trialExpired
        ? "Prueba vencida"
        : `Prueba · quedan ${daysLeft} ${daysLeft === 1 ? "día" : "días"}`
      : plan.planName
    : me?.tenant?.plan ?? ""
```

y reemplazar `• {me?.tenant?.plan || "Free"}` por `• {planLabel}`.

- [ ] **Step 4: Verificar**

Run (en `WEB/`): `npx tsc -b --noEmit`
Expected: siguen solo los errores de `MetaConnectCard.tsx` y `AdminTenantDetailPage.tsx` (Task 13, Step 6).

- [ ] **Step 5: Commit**

```bash
git -C WEB add -A
git -C WEB commit -m "feat(planes): aviso del plan y etiqueta con días de prueba en el panel"
```

---

### Task 16: Panel del cliente — canales, equipo y simulación

**Files:**
- Modify: `WEB/src/components/settings/MetaConnectCard.tsx`
- Modify: `WEB/src/pages/SettingsChannelsPage.tsx`
- Modify: `WEB/src/components/settings/InviteAgentModal.tsx`
- Modify: `WEB/src/components/simulation/BotSimulationChat.tsx`

- [ ] **Step 1: `MetaConnectCard` — elegir canal y bloqueo**

1. Agregar a `Props`:

```tsx
  /** Motivo por el que el plan no deja conectar canales nuevos (null = puede). */
  blockReason?: string | null
```

   y desestructurarlo en la firma: `({ messenger, instagram, onDisconnect, isDisconnectPending, blockReason })`.

2. Debajo de `const [pages, setPages] = useState<MetaPageOption[] | null>(null)` agregar:

```tsx
  const [choosePage, setChoosePage] = useState<MetaPageOption | null>(null)
```

3. En `handleResult`, al principio:

```tsx
    if (result.status === "choose_channel") {
      setPages(null)
      setChoosePage(result.pages[0] ?? null)
      return
    }
    setChoosePage(null)
```

   y reemplazar el cálculo del `notice` por:

```tsx
    const types = result.channels.map((c) => c.type)
    setNotice(
      types.includes("Messenger") && types.includes("Instagram")
        ? "¡Listo! Messenger e Instagram quedaron conectados."
        : types.includes("Instagram")
          ? "¡Listo! Instagram quedó conectado."
          : "¡Listo! Messenger quedó conectado.",
    )
```

4. Reemplazar la función `choosePage` existente (la que recibe `pageId`) por dos funciones:

```tsx
  const selectPageById = async (pageId: string) => {
    setError(null)
    try {
      handleResult(await selectPage.mutateAsync({ pageId }))
    } catch (e) {
      setError(apiErrorMessage(e))
    }
  }

  const selectChannel = async (only: "Messenger" | "Instagram") => {
    if (!choosePage) return
    setError(null)
    try {
      handleResult(await selectPage.mutateAsync({ pageId: choosePage.id, only }))
    } catch (e) {
      setError(apiErrorMessage(e))
    }
  }
```

   y en el listado de páginas cambiar `onClick={() => choosePage(page.id)}` por `onClick={() => selectPageById(page.id)}`.

5. En `startLogin`, al principio también limpiar: `setChoosePage(null)`.

6. El botón de conectar: cambiar `disabled={!config?.enabled || isBusy}` por:

```tsx
            disabled={!config?.enabled || isBusy || (!isConnected && !!blockReason)}
```

   (Reconectar sigue permitido aunque el plan esté lleno.)

7. Debajo del bloque `{lostAccess && !isConnected && (...)}`, agregar:

```tsx
      {blockReason && !isConnected && (
        <div className="p-3 rounded-xl bg-muted/40 border text-xs text-muted-foreground flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-px" />
          <span>{blockReason}</span>
        </div>
      )}

      {choosePage && (
        <div className="p-4 rounded-xl bg-muted/20 border space-y-3 animate-in fade-in duration-200">
          <p className="text-xs font-semibold">
            Tu plan tiene lugar para un canal más. ¿Cuál de "{choosePage.name}" querés conectar?
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button size="sm" variant="outline" className="text-xs" disabled={selectPage.isPending} onClick={() => selectChannel("Messenger")}>
              <Facebook className="h-3.5 w-3.5 mr-1.5 text-blue-600" />
              Messenger
            </Button>
            <Button size="sm" variant="outline" className="text-xs" disabled={selectPage.isPending} onClick={() => selectChannel("Instagram")}>
              <Instagram className="h-3.5 w-3.5 mr-1.5 text-pink-600" />
              Instagram{choosePage.instagramUsername ? ` (@${choosePage.instagramUsername})` : ""}
            </Button>
          </div>
        </div>
      )}
```

- [ ] **Step 2: `SettingsChannelsPage` — bloqueo y errores visibles**

1. Imports: `import { usePlan } from "../hooks/usePlan"` y `import { channelBlockReason, planErrorMessage } from "../lib/plan"`.

2. Debajo de los hooks de `useConnect*`, agregar:

```tsx
  const { data: plan } = usePlan()
  const blockReason = plan ? channelBlockReason(plan) : null
  const [connectError, setConnectError] = useState<string | null>(null)

  // Corre una conexión manual y muestra el motivo si el plan la rechaza
  const runConnect = async (action: () => Promise<unknown>, fallback: string) => {
    setConnectError(null)
    try {
      await action()
      return true
    } catch (e) {
      setConnectError(planErrorMessage(e) ?? fallback)
      return false
    }
  }
```

3. En `handleSaveWhatsApp`, reemplazar el `await connectWA({...})` y las dos líneas siguientes por:

```tsx
    const ok = await runConnect(
      () => connectWA({ phoneNumberId: waPhoneId.trim(), wabaId: waWabaId.trim() || undefined, accessToken: waToken.trim() }),
      "No se pudo conectar WhatsApp. Revisá los datos.",
    )
    if (!ok) return
    setShowWAForm(false)
    setWaToken("")
```

   Hacer lo mismo en `handleSaveInstagram` y en el handler de Messenger: envolver la llamada `connectIG(...)` / `connectFB(...)` en `runConnect(() => ..., "No se pudo conectar Instagram. Revisá los datos.")` / `"No se pudo conectar Messenger. Revisá los datos."` y cortar con `if (!ok) return` antes de cerrar el formulario.

4. Arriba de la primera tarjeta de canales (justo después del bloque del webhook y antes de la tarjeta de WhatsApp), agregar:

```tsx
        {(blockReason || connectError) && (
          <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-px" />
            <span>{connectError ?? blockReason}</span>
          </div>
        )}
```

5. Botón "Conectar WhatsApp": agregar `disabled={!!blockReason}`.
6. Botones submit de los formularios manuales (líneas ~508 y ~629): sumar a su `disabled` la condición `|| (!!blockReason && igChannel?.status !== "Active")` para Instagram y `|| (!!blockReason && fbChannel?.status !== "Active")` para Messenger.
7. En `<MetaConnectCard ... />` agregar la prop `blockReason={blockReason}`.

- [ ] **Step 3: `InviteAgentModal` — bloqueo y error del plan**

1. Imports: `import { usePlan } from "../../hooks/usePlan"` y `import { inviteBlockReason, planErrorMessage } from "../../lib/plan"`.
2. Cambiar la desestructuración de `useMutation` a `const { mutate, isPending, isError, error, reset } = useMutation({...})` y en `onSuccess` agregar `queryClient.invalidateQueries({ queryKey: ["plan"] })`.
3. Debajo de `useMutation`, agregar:

```tsx
  const { data: plan } = usePlan()
  const blockReason = plan ? inviteBlockReason(plan) : null
```

4. Reemplazar el `<Button variant="outline">` del trigger por:

```tsx
        <Button variant="outline" disabled={!!blockReason} title={blockReason ?? undefined}>
```

5. Reemplazar el párrafo de error por:

```tsx
          {isError && (
            <p className="text-sm text-destructive">
              {planErrorMessage(error) ?? "No se pudo enviar la invitación. Revisá el email e intentá de nuevo."}
            </p>
          )}
```

6. Debajo del `<DialogTrigger>` (fuera del diálogo), si querés que el motivo se vea sin pasar el mouse, envolver el componente así:

```tsx
  return (
    <div className="flex flex-col items-end gap-1">
      <Dialog ...>{/* igual que antes */}</Dialog>
      {blockReason && <p className="text-[11px] text-muted-foreground max-w-xs text-right">{blockReason}</p>}
    </div>
  )
```

- [ ] **Step 4: `BotSimulationChat` — contador y mensaje del plan**

1. Imports: `import { useQueryClient } from "@tanstack/react-query"`, `import { usePlan } from "../../hooks/usePlan"`, `import { planErrorMessage } from "../../lib/plan"`.
2. Dentro del componente:

```tsx
  const queryClient = useQueryClient()
  const { data: plan } = usePlan()
  const remainingToday =
    plan?.dailySimulationLimit != null ? Math.max(0, plan.dailySimulationLimit - plan.simulationsToday) : null
```

3. En el `try` del envío, después de `setMessages((prev) => [...prev, botMsg])`, agregar `queryClient.invalidateQueries({ queryKey: ["plan"] })`.
4. Cambiar el `catch {` del envío a `catch (e) {` y su contenido a:

```tsx
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: planErrorMessage(e) ?? "Ocurrió un error al contactar el motor del bot.",
        },
      ])
```

5. En el header, al lado del título, mostrar el contador cuando hay tope:

```tsx
          {remainingToday !== null && (
            <span className="text-[11px] text-muted-foreground">
              Te quedan {remainingToday} {remainingToday === 1 ? "respuesta" : "respuestas"} de prueba hoy
            </span>
          )}
```

- [ ] **Step 5: Verificar**

Run (en `WEB/`): `npx tsc -b --noEmit && npx vitest run`
Expected: sin errores de tipos salvo `AdminTenantDetailPage.tsx` (Task 18); pruebas PASS.

- [ ] **Step 6: Commit**

```bash
git -C WEB add -A
git -C WEB commit -m "feat(planes): canales, equipo y simulación muestran los límites del plan"
```

---

### Task 17: Admin — pantalla "Planes"

**Files:**
- Create: `WEB/src/pages/AdminPlansPage.tsx`
- Modify: `WEB/src/router.tsx` (import + ruta)
- Modify: `WEB/src/components/layout/AdminLayout.tsx:48-52`

- [ ] **Step 1: Página**

```tsx
// WEB/src/pages/AdminPlansPage.tsx
import { useState } from "react"
import { AdminErrorState, AdminPage, AdminPageHeader } from "../components/admin/AdminPage"
import { Button } from "../components/ui/button"
import { Input } from "../components/ui/input"
import { Label } from "../components/ui/label"
import { useAdminPlans, useUpdateAdminPlan } from "../hooks/useAdmin"
import type { PlanDefinitionDto, UpdatePlanDefinitionRequest } from "../types/api.types"

export function AdminPlansPage() {
  const { data: plans, isLoading, error, refetch } = useAdminPlans()

  return (
    <AdminPage>
      <AdminPageHeader
        title="Planes"
        description="Valores de cada plan. Los cambios se aplican enseguida a todos los negocios de ese plan."
      />
      {error ? (
        <AdminErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading || !plans ? (
        <p className="text-sm text-muted-foreground">Cargando planes…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {plans.map((p) => (
            <PlanCard key={p.plan} plan={p} />
          ))}
        </div>
      )}
    </AdminPage>
  )
}

const toNumber = (v: FormDataEntryValue | null) => Number(v ?? 0)
const toOptionalNumber = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : Number(v))

function PlanCard({ plan }: { plan: PlanDefinitionDto }) {
  const update = useUpdateAdminPlan()
  const [saved, setSaved] = useState(false)
  const isTrial = plan.plan === "Trial"
  const serverError = (update.error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const data: UpdatePlanDefinitionRequest = {
      displayName: String(fd.get("displayName") ?? ""),
      monthlyPriceUsd: toNumber(fd.get("monthlyPriceUsd")),
      includedChannels: toNumber(fd.get("includedChannels")),
      extraChannelPriceUsd: toOptionalNumber(fd.get("extraChannelPriceUsd")),
      monthlyConversationQuota: toNumber(fd.get("monthlyConversationQuota")),
      maxAgents: toNumber(fd.get("maxAgents")),
      adTaggingEnabled: fd.get("adTaggingEnabled") === "on",
      dailySimulationLimit: toOptionalNumber(fd.get("dailySimulationLimit")),
      trialDays: isTrial ? toOptionalNumber(fd.get("trialDays")) : null,
    }
    setSaved(false)
    update.mutate({ plan: plan.plan, data }, { onSuccess: () => setSaved(true) })
  }

  return (
    <form onSubmit={onSubmit} className="rounded-xl border bg-card p-5 shadow-sm space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold text-foreground">{plan.displayName}</h2>
        <span className="text-[11px] text-muted-foreground font-mono">{plan.plan}</span>
      </div>

      <Field label="Nombre visible" name="displayName" defaultValue={plan.displayName} type="text" />
      {!isTrial && <Field label="Precio mensual (USD)" name="monthlyPriceUsd" defaultValue={plan.monthlyPriceUsd} step="0.01" />}
      {isTrial && <input type="hidden" name="monthlyPriceUsd" value="0" />}
      <Field label="Canales incluidos (0 a 3)" name="includedChannels" defaultValue={plan.includedChannels} min={0} max={3} />
      {!isTrial && (
        <Field
          label="Precio del canal extra (USD, vacío = no se venden)"
          name="extraChannelPriceUsd"
          defaultValue={plan.extraChannelPriceUsd ?? ""}
          step="0.01"
        />
      )}
      {!isTrial && (
        <Field label="Cupo mensual de conversaciones" name="monthlyConversationQuota" defaultValue={plan.monthlyConversationQuota} min={0} />
      )}
      {isTrial && <input type="hidden" name="monthlyConversationQuota" value="0" />}
      <Field label="Personas en el equipo (con el dueño)" name="maxAgents" defaultValue={plan.maxAgents} min={1} />
      <Field
        label="Respuestas simuladas por día (vacío = sin tope)"
        name="dailySimulationLimit"
        defaultValue={plan.dailySimulationLimit ?? ""}
        min={1}
      />
      {isTrial && <Field label="Días de prueba" name="trialDays" defaultValue={plan.trialDays ?? 14} min={1} />}

      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" name="adTaggingEnabled" defaultChecked={plan.adTaggingEnabled} />
        Etiqueta las conversaciones que llegan desde anuncios
      </label>

      {serverError && <p className="text-xs text-destructive">{serverError}</p>}
      {saved && !update.isPending && <p className="text-xs text-emerald-600">Guardado.</p>}

      <Button type="submit" size="sm" className="h-8 text-xs" disabled={update.isPending}>
        {update.isPending ? "Guardando…" : "Guardar"}
      </Button>
    </form>
  )
}

function Field({
  label,
  name,
  defaultValue,
  type = "number",
  ...rest
}: {
  label: string
  name: string
  defaultValue: string | number
  type?: string
  step?: string
  min?: number
  max?: number
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={name} className="text-xs">{label}</Label>
      <Input id={name} name={name} type={type} defaultValue={defaultValue} className="h-8 text-xs" {...rest} />
    </div>
  )
}
```

- [ ] **Step 2: Ruta y menú**

En `router.tsx`: `import { AdminPlansPage } from "./pages/AdminPlansPage"` y dentro de los hijos de `AdminLayout`, debajo de `admin/tenants/:id`:

```tsx
      { path: "admin/plans", element: <AdminPlansPage /> },
```

En `AdminLayout.tsx`, sumar `Layers` al import de `lucide-react` y reemplazar `adminNav` por:

```tsx
const adminNav = [
  { to: "/admin", icon: Building2, label: "Negocios", end: true },
  { to: "/admin/plans", icon: Layers, label: "Planes" },
  { to: "/admin/settings", icon: Cpu, label: "Precios de modelos IA" },
  { to: "/admin/audit-log", icon: History, label: "Registro de auditoría" },
]
```

- [ ] **Step 3: Verificar**

Run (en `WEB/`): `npx tsc -b --noEmit`
Expected: solo queda el error de `AdminTenantDetailPage.tsx`.

- [ ] **Step 4: Commit**

```bash
git -C WEB add -A
git -C WEB commit -m "feat(admin): pantalla Planes para editar los valores de cada plan"
```

---

### Task 18: Admin — detalle del negocio, lista y filtros

**Files:**
- Modify: `WEB/src/pages/AdminTenantDetailPage.tsx:103-125, 155-157, 327-390`
- Modify: `WEB/src/components/admin/TenantTable.tsx`
- Modify: `WEB/src/components/admin/TenantFilters.tsx:60-63`

- [ ] **Step 1: Formulario de configuración**

1. Reemplazar `handleUpdateConfig` y `toggleStatusDirect` por:

```tsx
  const handleUpdateConfig = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const trialEnds = fd.get("trialEndsAt") as string | null
    const req: UpdateTenantConfigRequest = {
      plan: fd.get("plan") as string,
      status: fd.get("status") as string,
      conversationQuota: fd.get("conversationQuota") ? Number(fd.get("conversationQuota")) : null,
      internalNotes: (fd.get("internalNotes") as string) || null,
      trialEndsAt: trialEnds ? new Date(`${trialEnds}T23:59:59Z`).toISOString() : null,
      extraChannels: Number(fd.get("extraChannels") ?? 0),
    }
    updateConfig.mutate(req)
  }

  // Conserva el resto de la configuración (antes borraba las notas internas)
  const currentConfig = (): UpdateTenantConfigRequest => ({
    plan: tenant.plan,
    status: tenant.status,
    conversationQuota: tenant.conversationQuota,
    internalNotes: tenant.internalNotes,
    trialEndsAt: tenant.trialEndsAt,
    extraChannels: tenant.extraChannels,
  })

  const toggleStatusDirect = () => {
    updateConfig.mutate({ ...currentConfig(), status: tenant.status === "Active" ? "Suspended" : "Active" })
  }

  const extendTrial = () => {
    const base = tenant.trialEndsAt && new Date(tenant.trialEndsAt) > new Date() ? new Date(tenant.trialEndsAt) : new Date()
    base.setUTCDate(base.getUTCDate() + 7)
    updateConfig.mutate({ ...currentConfig(), trialEndsAt: base.toISOString() })
  }
```

2. Donde el encabezado muestra `{tenant.plan}` (línea ~156), cambiarlo por `{tenant.planName}`.

3. Dentro del `<form onSubmit={handleUpdateConfig}>`, reemplazar el bloque del `<select name="plan">` (con sus tres `<option>`) por:

```tsx
            <div className="space-y-1.5">
              <Label className="text-xs">Plan</Label>
              <select name="plan" defaultValue={tenant.plan} className={selectCls}>
                <option value="Trial">Prueba</option>
                <option value="Basic">Un canal</option>
                <option value="Pro">Pack completo</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Fin de la prueba</Label>
              <div className="flex gap-2">
                <Input
                  type="date"
                  name="trialEndsAt"
                  defaultValue={tenant.trialEndsAt ? tenant.trialEndsAt.slice(0, 10) : ""}
                  className="text-xs"
                />
                <Button type="button" variant="outline" size="sm" className="h-9 text-xs" onClick={extendTrial} disabled={updateConfig.isPending}>
                  +7 días
                </Button>
              </div>
              <span className="text-[11px] text-muted-foreground block">Solo aplica si el plan es Prueba.</span>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Canales extra (0 a 2)</Label>
              <Input type="number" name="extraChannels" min={0} max={2} defaultValue={tenant.extraChannels} className="text-xs" />
              <span className="text-[11px] text-muted-foreground block">Solo suman en el plan Un canal.</span>
            </div>
```

4. En el campo de cupo, cambiar el `placeholder` y la ayuda:

```tsx
                placeholder={tenant.effectiveQuota != null ? `Usa el del plan (${tenant.effectiveQuota})` : "Sin cupo en la prueba"}
```

```tsx
              <span className="text-[11px] text-muted-foreground block">
                Este mes: {tenant.conversationsThisMonth}
                {tenant.effectiveQuota != null ? ` de ${tenant.effectiveQuota}` : ""} conversaciones. Vacío = usa el cupo del plan.
              </span>
```

5. En el `<textarea name="internalNotes">`, agregar `defaultValue={tenant.internalNotes ?? ""}`.

6. Mostrar el error del servidor debajo del botón de guardar:

```tsx
              {(updateConfig.error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message && (
                <p className="text-xs text-destructive mt-2">
                  {(updateConfig.error as { response?: { data?: { message?: string } } }).response?.data?.message}
                </p>
              )}
```

- [ ] **Step 2: Lista de negocios**

En `TenantTable.tsx`:

1. Cambiar el encabezado `<Th align="center">Convs. (30d)</Th>` por `<Th align="center">Cupo del mes</Th>`.
2. Cambiar `<PlanBadge plan={t.plan} />` por `<PlanBadge plan={t.plan} name={t.planName} />`.
3. Reemplazar el `<td>` de "Convs 30d + Quota" por:

```tsx
                  {/* Cupo del mes */}
                  <td className="px-3.5 py-3 text-center">
                    <QuotaCell used={t.conversationsThisMonth} quota={t.effectiveQuota} />
                  </td>
```

4. Reemplazar `PlanBadge` y agregar `QuotaCell` al final del archivo:

```tsx
function PlanBadge({ plan, name }: { plan: string; name: string }) {
  const tone =
    plan === "Pro"
      ? "bg-primary/10 text-primary font-semibold"
      : plan === "Trial"
        ? "bg-amber-500/10 text-amber-700 font-medium"
        : "bg-muted text-muted-foreground font-medium"
  return <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] ${tone}`}>{name}</span>
}

function QuotaCell({ used, quota }: { used: number; quota: number | null }) {
  if (quota == null || quota === 0) return <span className="text-muted-foreground">—</span>
  const ratio = used / quota
  const tone = ratio >= 1 ? "text-destructive font-semibold" : ratio >= 0.8 ? "text-amber-600 font-semibold" : "text-foreground"
  return (
    <span className={tone}>
      {used}
      <span className="text-[10px] text-muted-foreground"> / {quota}</span>
    </span>
  )
}
```

- [ ] **Step 3: Filtro por plan**

En `TenantFilters.tsx`, reemplazar las tres `<option>` de planes (Basic/Pro/Enterprise) por:

```tsx
            <option value="Trial">Prueba</option>
            <option value="Basic">Un canal</option>
            <option value="Pro">Pack completo</option>
```

- [ ] **Step 4: Verificar todo el panel**

Run (en `WEB/`): `npx tsc -b --noEmit && npx vitest run && npm run build`
Expected: sin errores de tipos, pruebas PASS y build OK.

- [ ] **Step 5: Commit**

```bash
git -C WEB add -A
git -C WEB commit -m "feat(admin): plan, prueba, canales extra y cupo del mes en el detalle y la lista de negocios"
```

---

### Task 19: Verificación final de punta a punta

- [ ] **Step 1: Suite completa de la API**

Run: `dotnet test API/tests/ChatOmnicanal.Integration.Tests`
Expected: 121 pruebas, 0 fallas.

- [ ] **Step 2: Web**

Run (en `WEB/`): `npx tsc -b --noEmit && npx vitest run && npm run build`
Expected: todo OK.

- [ ] **Step 3: Prueba manual con la app corriendo**

Levantar API y panel desde los worktrees (ver `COMO-CORRER-LOCAL.md`; aplicar la migración nueva con `dotnet ef database update` desde `API/`). Revisar:

1. **Admin → Planes:** se ven las 3 tarjetas. Cambiar el cupo de "Un canal" y guardar: aparece "Guardado" y queda en el Registro de auditoría.
2. **Admin → Negocios:** columna "Cupo del mes" y nombres de plan nuevos. El filtro por plan funciona.
3. **Registrar un negocio nuevo:** queda en "Prueba · quedan 14 días". En Canales los botones de conectar están desactivados con el motivo. En Simulación aparece "Te quedan 30 respuestas de prueba hoy".
4. **Admin → ese negocio → plan "Un canal":** el cliente puede conectar un canal. Al conectar Facebook con una Página que tiene Instagram, pregunta "¿Messenger o Instagram?".
5. **Suspender el negocio:** el panel del cliente muestra el aviso rojo y un mensaje entrante queda en la bandeja sin respuesta del bot.

- [ ] **Step 4: Cerrar la rama**

Usar `superpowers:finishing-a-development-branch` en cada worktree (API y Web).
