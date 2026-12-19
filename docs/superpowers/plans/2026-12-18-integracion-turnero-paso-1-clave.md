# Integración con el turnero — Paso 1: clave de integración (servidor) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el dueño o un administrativo de una sucursal del turnero genere, consulte y revoque una clave, y que con esa clave un sistema externo (PentaBot) se autentique en `/api/integracion/...` limitado a esa sucursal.

**Architecture:**
- La clave legible (`tk_` + 43 caracteres) se muestra una sola vez. Se guarda solo su hash SHA-256 en la tabla `clave_integracion`, y hay como máximo una activa por sucursal.
- Un esquema de autenticación propio (`ClaveIntegracion`) lee el encabezado `X-Api-Key`, busca la clave en una conexión aparte y arma un usuario con el claim `sucursalId`. Así los filtros por sucursal de `AppDbContext` se aplican solos en las direcciones de integración.
- Ese esquema solo corre donde se pide explícitamente, así que la clave no sirve para las direcciones del personal.

**Tech Stack:** .NET 8, EF Core 8 + Npgsql, xUnit + FluentAssertions, Testcontainers (pruebas HTTP con `HttpTestFixture`).

**Dónde:** worktree `C:\JUAN RUIZ\Trabajos\integracion-turnero\turnero-backend`, rama `integracion-pentabot`. Todos los comandos se corren desde esa carpeta.

**Diseño:** `docs/superpowers/specs/2026-12-18-integracion-turnero-parte-1-design.md` (repo de PentaBot), sección 1.

---

## Archivos

| Archivo | Qué hace |
|---|---|
| Crear `src/Domain/Entities/ClaveIntegracion.cs` | Entidad: hash, últimos 4, fechas, revocada |
| Crear `src/Infrastructure/Data/Configurations/ClaveIntegracionConfiguration.cs` | Tabla, índice único por hash, una activa por sucursal y proveedor |
| Modificar `src/Infrastructure/Data/AppDbContext.cs` | `DbSet<ClaveIntegracion>` |
| Crear migración `AddClaveIntegracion` | Tabla nueva |
| Crear `src/Application/Utilities/ClaveIntegracionGenerador.cs` | Generar clave, hash, últimos 4 |
| Crear `src/Application/Interfaces/IClaveIntegracionRepository.cs` y `src/Infrastructure/Repositories/ClaveIntegracionRepository.cs` | Buscar activa por sucursal o por hash |
| Crear `src/Application/DTOs/Integracion/ClaveIntegracionDtos.cs` | Estado y clave generada |
| Crear `src/Application/Services/ClaveIntegracionService.cs` | Estado, generar, revocar, validar y registrar uso |
| Crear `src/Api/Services/ClaveIntegracionAuthHandler.cs` | Esquema de autenticación por `X-Api-Key` |
| Crear `src/Api/Controllers/IntegracionesController.cs` | Gestión de la clave (personal, con JWT) |
| Crear `src/Api/Controllers/IntegracionController.cs` | `GET /api/integracion/conexion` (con clave) |
| Modificar `src/Api/Program.cs` | Registrar repositorio, servicio y esquema |
| Crear `tests/TurneroApp.Tests/Services/ClaveIntegracionGeneradorTests.cs` | Pruebas unitarias del generador |
| Crear `tests/TurneroApp.IntegrationTests/Security/ClaveIntegracionHttpTests.cs` | Pruebas HTTP de punta a punta |

---

### Task 1: Generador de claves

**Files:**
- Create: `src/Application/Utilities/ClaveIntegracionGenerador.cs`
- Test: `tests/TurneroApp.Tests/Services/ClaveIntegracionGeneradorTests.cs`

- [ ] **Step 1: Escribir la prueba**

```csharp
using FluentAssertions;
using TurneroApp.Application.Utilities;
using Xunit;

namespace TurneroApp.Tests.Services;

public class ClaveIntegracionGeneradorTests
{
    [Fact]
    public void La_clave_tiene_prefijo_y_es_distinta_cada_vez()
    {
        var a = ClaveIntegracionGenerador.Generar();
        var b = ClaveIntegracionGenerador.Generar();
        a.Should().StartWith("tk_").And.HaveLength(46);   // "tk_" + 43 de 32 bytes en base64url
        a.Should().NotBe(b);
        a.Should().MatchRegex("^tk_[A-Za-z0-9_-]+$");
    }

    [Fact]
    public void El_hash_es_siempre_el_mismo_para_la_misma_clave_y_no_contiene_la_clave()
    {
        var clave = ClaveIntegracionGenerador.Generar();
        var h = ClaveIntegracionGenerador.Hash(clave);
        h.Should().Be(ClaveIntegracionGenerador.Hash(clave));
        h.Should().MatchRegex("^[0-9a-f]{64}$");
        h.Should().NotContain(clave[3..]);
    }

    [Fact]
    public void Ultimos4_devuelve_el_final_de_la_clave() =>
        ClaveIntegracionGenerador.Ultimos4("tk_abcdefXYZ9").Should().Be("XYZ9");
}
```

- [ ] **Step 2: Correr y ver que falla**

Run: `dotnet test tests/TurneroApp.Tests --filter "FullyQualifiedName~ClaveIntegracionGeneradorTests"`
Expected: FAIL de compilación, porque `ClaveIntegracionGenerador` no existe.

- [ ] **Step 3: Implementar**

```csharp
using System.Security.Cryptography;
using System.Text;

namespace TurneroApp.Application.Utilities;

/// <summary>
/// Claves para sistemas externos (PentaBot). Son 32 bytes al azar: alcanza con SHA-256 para guardarlas,
/// no hace falta un hash lento como el de las contraseñas.
/// </summary>
public static class ClaveIntegracionGenerador
{
    public const string Prefijo = "tk_";

    public static string Generar() =>
        Prefijo + Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public static string Hash(string clave) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(clave))).ToLowerInvariant();

    public static string Ultimos4(string clave) => clave.Length <= 4 ? clave : clave[^4..];
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `dotnet test tests/TurneroApp.Tests --filter "FullyQualifiedName~ClaveIntegracionGeneradorTests"`
Expected: PASS (3 pruebas)

- [ ] **Step 5: Commit**

```bash
git add src/Application/Utilities/ClaveIntegracionGenerador.cs tests/TurneroApp.Tests/Services/ClaveIntegracionGeneradorTests.cs
git commit -m "feat(integracion): generador y hash de claves de integración"
```

---

### Task 2: Entidad, tabla y migración

**Files:**
- Create: `src/Domain/Entities/ClaveIntegracion.cs`
- Create: `src/Infrastructure/Data/Configurations/ClaveIntegracionConfiguration.cs`
- Modify: `src/Infrastructure/Data/AppDbContext.cs` (junto a `SucursalMercadoPagos`)
- Create: migración `AddClaveIntegracion`

- [ ] **Step 1: Entidad**

```csharp
namespace TurneroApp.Domain.Entities;

/// <summary>
/// Clave con la que un sistema externo usa la API de integración de una sucursal.
/// Se guarda solo el hash: la clave legible se muestra una única vez, al generarla.
/// </summary>
public class ClaveIntegracion
{
    public const string ProveedorPentaBot = "PentaBot";

    public Guid Id { get; set; }
    public Guid SucursalId { get; set; }
    public string Proveedor { get; set; } = ProveedorPentaBot;
    public string ClaveHash { get; set; } = string.Empty;
    public string Ultimos4 { get; set; } = string.Empty;
    public DateTime FechaCreacionUtc { get; set; }
    public DateTime? UltimoUsoUtc { get; set; }
    public DateTime? RevocadaUtc { get; set; }

    public Sucursal Sucursal { get; set; } = null!;
}
```

- [ ] **Step 2: Configuración EF**

```csharp
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TurneroApp.Domain.Entities;

namespace TurneroApp.Infrastructure.Data.Configurations;

public class ClaveIntegracionConfiguration : IEntityTypeConfiguration<ClaveIntegracion>
{
    public void Configure(EntityTypeBuilder<ClaveIntegracion> builder)
    {
        builder.ToTable("clave_integracion");
        builder.HasKey(e => e.Id);
        builder.Property(e => e.Id).ValueGeneratedNever();
        builder.Property(e => e.Proveedor).IsRequired().HasMaxLength(30);
        builder.Property(e => e.ClaveHash).IsRequired().HasMaxLength(64);
        builder.Property(e => e.Ultimos4).IsRequired().HasMaxLength(4);
        builder.Property(e => e.FechaCreacionUtc).HasColumnType("timestamptz").IsRequired();
        builder.Property(e => e.UltimoUsoUtc).HasColumnType("timestamptz");
        builder.Property(e => e.RevocadaUtc).HasColumnType("timestamptz");

        builder.HasOne(e => e.Sucursal).WithMany().HasForeignKey(e => e.SucursalId).OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(e => e.ClaveHash).IsUnique();
        // Una sola clave activa por sucursal y proveedor
        builder.HasIndex(e => new { e.SucursalId, e.Proveedor })
            .IsUnique()
            .HasFilter("\"RevocadaUtc\" IS NULL");
    }
}
```

- [ ] **Step 3: `DbSet` en `AppDbContext`**, debajo de `public DbSet<SucursalMercadoPago> SucursalMercadoPagos => Set<SucursalMercadoPago>();`:

```csharp
    public DbSet<ClaveIntegracion> ClavesIntegracion => Set<ClaveIntegracion>();
```

No lleva filtro global: la clave se busca antes de saber de qué sucursal es, y la gestión siempre filtra por `SucursalId` explícito.

- [ ] **Step 4: Migración**

Run: `dotnet ef migrations add AddClaveIntegracion --project src/Infrastructure --startup-project src/Api`
Expected:
- se crea `src/Infrastructure/Migrations/*_AddClaveIntegracion.cs`, con `CreateTable("clave_integracion")` y los dos índices; el segundo tiene `filter: "\"RevocadaUtc\" IS NULL"`;
- no aparece ningún otro cambio de modelo.

- [ ] **Step 5: Compilar**

Run: `dotnet build TurneroApp.sln`
Expected: compilación correcta, sin errores.

- [ ] **Step 6: Commit**

```bash
git add src/Domain/Entities/ClaveIntegracion.cs src/Infrastructure/Data/Configurations/ClaveIntegracionConfiguration.cs src/Infrastructure/Data/AppDbContext.cs src/Infrastructure/Migrations
git commit -m "feat(integracion): tabla de claves de integración"
```

---

### Task 3: Repositorio, DTOs y servicio

**Files:**
- Create: `src/Application/Interfaces/IClaveIntegracionRepository.cs`
- Create: `src/Infrastructure/Repositories/ClaveIntegracionRepository.cs`
- Create: `src/Application/DTOs/Integracion/ClaveIntegracionDtos.cs`
- Create: `src/Application/Services/ClaveIntegracionService.cs`
- Modify: `src/Api/Program.cs` (registro, junto a los demás repositorios y servicios)

- [ ] **Step 1: Interfaz del repositorio**

```csharp
using TurneroApp.Domain.Entities;

namespace TurneroApp.Application.Interfaces;

public interface IClaveIntegracionRepository : IGenericRepository<ClaveIntegracion>
{
    Task<ClaveIntegracion?> GetActivaAsync(Guid sucursalId, string proveedor);
    Task<ClaveIntegracion?> GetActivaPorHashAsync(string claveHash);
}
```

- [ ] **Step 2: Repositorio**

```csharp
using Microsoft.EntityFrameworkCore;
using TurneroApp.Application.Interfaces;
using TurneroApp.Domain.Entities;
using TurneroApp.Infrastructure.Data;

namespace TurneroApp.Infrastructure.Repositories;

public class ClaveIntegracionRepository : GenericRepository<ClaveIntegracion>, IClaveIntegracionRepository
{
    public ClaveIntegracionRepository(AppDbContext context) : base(context) { }

    public Task<ClaveIntegracion?> GetActivaAsync(Guid sucursalId, string proveedor) =>
        _dbSet.FirstOrDefaultAsync(e => e.SucursalId == sucursalId && e.Proveedor == proveedor && e.RevocadaUtc == null);

    public Task<ClaveIntegracion?> GetActivaPorHashAsync(string claveHash) =>
        _dbSet.Include(e => e.Sucursal).FirstOrDefaultAsync(e => e.ClaveHash == claveHash && e.RevocadaUtc == null);
}
```

- [ ] **Step 3: DTOs**

```csharp
namespace TurneroApp.Application.DTOs.Integracion;

/// <summary>Estado de la clave de una sucursal. Nunca incluye la clave.</summary>
public record ClaveIntegracionEstadoDto(bool Conectada, string? Ultimos4, DateTime? FechaCreacionUtc, DateTime? UltimoUsoUtc);

/// <summary>Clave recién generada: es la única vez que se devuelve legible.</summary>
public record ClaveIntegracionGeneradaDto(string Clave, string Ultimos4, DateTime FechaCreacionUtc);

/// <summary>Lo que devuelve GET /api/integracion/conexion.</summary>
public record ConexionIntegracionDto(Guid SucursalId, string Nombre, string Slug);
```

- [ ] **Step 4: Servicio**

```csharp
using TurneroApp.Application.DTOs.Integracion;
using TurneroApp.Application.Interfaces;
using TurneroApp.Application.Utilities;
using TurneroApp.Domain.Entities;

namespace TurneroApp.Application.Services;

/// <summary>Claves con las que sistemas externos (PentaBot) usan la API de integración de una sucursal.</summary>
public class ClaveIntegracionService
{
    /// <summary>El último uso se guarda como mucho cada 5 minutos, para no escribir en cada pedido.</summary>
    public static readonly TimeSpan IntervaloUltimoUso = TimeSpan.FromMinutes(5);

    private readonly IClaveIntegracionRepository _repo;

    public ClaveIntegracionService(IClaveIntegracionRepository repo) => _repo = repo;

    public async Task<ClaveIntegracionEstadoDto> ObtenerEstadoAsync(Guid sucursalId, string proveedor = ClaveIntegracion.ProveedorPentaBot)
    {
        var clave = await _repo.GetActivaAsync(sucursalId, proveedor);
        return clave is null
            ? new ClaveIntegracionEstadoDto(false, null, null, null)
            : new ClaveIntegracionEstadoDto(true, clave.Ultimos4, clave.FechaCreacionUtc, clave.UltimoUsoUtc);
    }

    /// <summary>Genera una clave nueva y revoca la anterior, si había.</summary>
    public async Task<ClaveIntegracionGeneradaDto> GenerarAsync(Guid sucursalId, string proveedor = ClaveIntegracion.ProveedorPentaBot)
    {
        var ahora = DateTime.UtcNow;
        var anterior = await _repo.GetActivaAsync(sucursalId, proveedor);
        if (anterior is not null)
        {
            anterior.RevocadaUtc = ahora;
            _repo.Update(anterior);
            await _repo.SaveChangesAsync();   // antes de insertar: el índice permite una sola activa
        }

        var legible = ClaveIntegracionGenerador.Generar();
        var nueva = new ClaveIntegracion
        {
            Id = Guid.NewGuid(),
            SucursalId = sucursalId,
            Proveedor = proveedor,
            ClaveHash = ClaveIntegracionGenerador.Hash(legible),
            Ultimos4 = ClaveIntegracionGenerador.Ultimos4(legible),
            FechaCreacionUtc = ahora,
        };
        await _repo.AddAsync(nueva);
        await _repo.SaveChangesAsync();
        return new ClaveIntegracionGeneradaDto(legible, nueva.Ultimos4, ahora);
    }

    /// <summary>Revoca la clave activa. Devuelve false si no había ninguna.</summary>
    public async Task<bool> RevocarAsync(Guid sucursalId, string proveedor = ClaveIntegracion.ProveedorPentaBot)
    {
        var clave = await _repo.GetActivaAsync(sucursalId, proveedor);
        if (clave is null) return false;
        clave.RevocadaUtc = DateTime.UtcNow;
        _repo.Update(clave);
        await _repo.SaveChangesAsync();
        return true;
    }

    /// <summary>La clave activa que corresponde a este texto, o null. Registra el uso.</summary>
    public async Task<ClaveIntegracion?> ValidarAsync(string? claveLegible)
    {
        if (string.IsNullOrWhiteSpace(claveLegible) || !claveLegible.StartsWith(ClaveIntegracionGenerador.Prefijo))
            return null;
        var clave = await _repo.GetActivaPorHashAsync(ClaveIntegracionGenerador.Hash(claveLegible.Trim()));
        if (clave is null) return null;

        var ahora = DateTime.UtcNow;
        if (clave.UltimoUsoUtc is null || ahora - clave.UltimoUsoUtc > IntervaloUltimoUso)
        {
            clave.UltimoUsoUtc = ahora;
            _repo.Update(clave);
            await _repo.SaveChangesAsync();
        }
        return clave;
    }
}
```

- [ ] **Step 5: Registro en `Program.cs`**, junto a los demás repositorios y servicios:

```csharp
builder.Services.AddScoped<IClaveIntegracionRepository, ClaveIntegracionRepository>();
builder.Services.AddScoped<ClaveIntegracionService>();
```

- [ ] **Step 6: Compilar**

Run: `dotnet build TurneroApp.sln`
Expected: compilación correcta.

- [ ] **Step 7: Commit**

```bash
git add src/Application/Interfaces/IClaveIntegracionRepository.cs src/Infrastructure/Repositories/ClaveIntegracionRepository.cs src/Application/DTOs/Integracion src/Application/Services/ClaveIntegracionService.cs src/Api/Program.cs
git commit -m "feat(integracion): servicio para generar, revocar y validar claves"
```

---

### Task 4: Gestión de la clave por el personal (pruebas primero)

**Files:**
- Create: `tests/TurneroApp.IntegrationTests/Security/ClaveIntegracionHttpTests.cs`
- Create: `src/Api/Controllers/IntegracionesController.cs`

- [ ] **Step 1: Pruebas de gestión**

```csharp
using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using TurneroApp.Application.DTOs.Integracion;
using TurneroApp.IntegrationTests.Helpers;
using TurneroApp.IntegrationTests.Infrastructure;
using Xunit;

namespace TurneroApp.IntegrationTests.Security;

/// <summary>Clave de integración con PentaBot: gestión por el personal y uso con X-Api-Key.</summary>
[Collection("HttpTests")]
public class ClaveIntegracionHttpTests : HttpIntegrationTestBase
{
    public ClaveIntegracionHttpTests(HttpTestFixture factory) : base(factory) { }

    private const string Base = "/api/integraciones/pentabot";

    private async Task<ClaveIntegracionGeneradaDto> GenerarAsync(Guid sucursalId)
    {
        UsarToken(TokenHelper.ParaSucursal(sucursalId));
        var r = await Client.PostAsync($"{Base}/clave?sucursalId={sucursalId}", null);
        r.StatusCode.Should().Be(HttpStatusCode.OK);
        return (await r.Content.ReadFromJsonAsync<ClaveIntegracionGeneradaDto>())!;
    }

    [Fact]
    public async Task Generar_devuelve_la_clave_una_vez_y_el_estado_no_la_muestra()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var generada = await GenerarAsync(s.Id);
        generada.Clave.Should().StartWith("tk_");

        var estado = await Client.GetFromJsonAsync<ClaveIntegracionEstadoDto>($"{Base}?sucursalId={s.Id}");
        estado!.Conectada.Should().BeTrue();
        estado.Ultimos4.Should().Be(generada.Clave[^4..]);
        (await Client.GetStringAsync($"{Base}?sucursalId={s.Id}")).Should().NotContain(generada.Clave);

        // En la base solo queda el hash
        var guardada = await Db.ClavesIntegracion.AsNoTracking().SingleAsync(c => c.SucursalId == s.Id);
        guardada.ClaveHash.Should().NotBe(generada.Clave).And.HaveLength(64);
    }

    [Fact]
    public async Task Sin_clave_el_estado_es_desconectado()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        UsarToken(TokenHelper.ParaSucursal(s.Id));
        var estado = await Client.GetFromJsonAsync<ClaveIntegracionEstadoDto>($"{Base}?sucursalId={s.Id}");
        estado!.Conectada.Should().BeFalse();
    }

    [Fact]
    public async Task Un_profesional_no_puede_generar_ni_revocar()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        UsarToken(TokenHelper.ParaSucursal(s.Id, rol: "Profesional"));
        (await Client.PostAsync($"{Base}/clave?sucursalId={s.Id}", null)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await Client.DeleteAsync($"{Base}/clave?sucursalId={s.Id}")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task No_se_puede_gestionar_la_clave_de_otra_sucursal()
    {
        var mia = await SeedHelper.SeedSucursalAsync(Db);
        var otra = await SeedHelper.SeedSucursalAsync(Db);
        UsarToken(TokenHelper.ParaSucursal(mia.Id));
        (await Client.PostAsync($"{Base}/clave?sucursalId={otra.Id}", null)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }
}
```

- [ ] **Step 2: Correr y ver que fallan**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~ClaveIntegracionHttpTests"`
Expected: FAIL. La dirección no existe: responde 404 donde se espera 200 o 403.

- [ ] **Step 3: Controlador**

```csharp
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TurneroApp.Application.DTOs.Integracion;
using TurneroApp.Application.Services;

namespace TurneroApp.Api.Controllers;

/// <summary>El dueño o un administrativo genera, consulta y revoca la clave de PentaBot de su sucursal.</summary>
[ApiController]
[Route("api/integraciones/pentabot")]
[Authorize]
public class IntegracionesController : ControllerBase
{
    private readonly ClaveIntegracionService _service;

    public IntegracionesController(ClaveIntegracionService service) => _service = service;

    /// <summary>Forbid si no es de la sucursal (salvo SuperAdmin) o, para cambiar la clave, si no es dueño ni administrativo.</summary>
    private IActionResult? ValidarAcceso(Guid sucursalId, bool paraModificar)
    {
        if (User.FindFirstValue("esSuperAdmin") == "true") return null;

        var claim = User.FindFirstValue("sucursalId");
        if (!Guid.TryParse(claim, out var tokenSucursalId) || tokenSucursalId != sucursalId)
            return Forbid();

        if (paraModificar)
        {
            var esAdmin = User.FindFirstValue(ClaimTypes.Role) == "Administrativo";
            var esOwner = User.FindFirstValue("esOwner") == "true";
            if (!esAdmin && !esOwner) return Forbid();
        }
        return null;
    }

    [HttpGet]
    [ProducesResponseType(typeof(ClaveIntegracionEstadoDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Estado([FromQuery] Guid sucursalId)
    {
        if (ValidarAcceso(sucursalId, paraModificar: false) is { } denied) return denied;
        return Ok(await _service.ObtenerEstadoAsync(sucursalId));
    }

    /// <summary>Genera una clave nueva (revoca la anterior). Es la única vez que se devuelve legible.</summary>
    [HttpPost("clave")]
    [ProducesResponseType(typeof(ClaveIntegracionGeneradaDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Generar([FromQuery] Guid sucursalId)
    {
        if (ValidarAcceso(sucursalId, paraModificar: true) is { } denied) return denied;
        return Ok(await _service.GenerarAsync(sucursalId));
    }

    [HttpDelete("clave")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Revocar([FromQuery] Guid sucursalId)
    {
        if (ValidarAcceso(sucursalId, paraModificar: true) is { } denied) return denied;
        await _service.RevocarAsync(sucursalId);
        return NoContent();
    }
}
```

- [ ] **Step 4: Correr y ver que pasan**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~ClaveIntegracionHttpTests"`
Expected: PASS (4 pruebas)

- [ ] **Step 5: Commit**

```bash
git add src/Api/Controllers/IntegracionesController.cs tests/TurneroApp.IntegrationTests/Security/ClaveIntegracionHttpTests.cs
git commit -m "feat(integracion): el personal genera, consulta y revoca la clave de PentaBot"
```

---

### Task 5: Autenticación con la clave y `GET /api/integracion/conexion`

**Files:**
- Modify: `tests/TurneroApp.IntegrationTests/Security/ClaveIntegracionHttpTests.cs`
- Create: `src/Api/Services/ClaveIntegracionAuthHandler.cs`
- Create: `src/Api/Controllers/IntegracionController.cs`
- Modify: `src/Api/Program.cs` (cadena de `AddAuthentication`)

- [ ] **Step 1: Pruebas de uso de la clave**, agregadas al final de la clase `ClaveIntegracionHttpTests`:

```csharp
    private async Task<HttpResponseMessage> ConexionAsync(string? clave)
    {
        SinToken();
        var req = new HttpRequestMessage(HttpMethod.Get, "/api/integracion/conexion");
        if (clave is not null) req.Headers.Add("X-Api-Key", clave);
        return await Client.SendAsync(req);
    }

    [Fact]
    public async Task Con_la_clave_se_ve_la_sucursal_de_la_clave()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var clave = (await GenerarAsync(s.Id)).Clave;

        var r = await ConexionAsync(clave);
        r.StatusCode.Should().Be(HttpStatusCode.OK);
        var conexion = await r.Content.ReadFromJsonAsync<ConexionIntegracionDto>();
        conexion!.SucursalId.Should().Be(s.Id);
        conexion.Nombre.Should().Be(s.Nombre);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("tk_inventada")]
    [InlineData("cualquier cosa")]
    public async Task Sin_clave_o_con_una_inventada_responde_401(string? clave) =>
        (await ConexionAsync(clave)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

    [Fact]
    public async Task Generar_otra_clave_deja_sin_efecto_la_anterior()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var vieja = (await GenerarAsync(s.Id)).Clave;
        var nueva = (await GenerarAsync(s.Id)).Clave;
        (await ConexionAsync(vieja)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await ConexionAsync(nueva)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Revocar_corta_la_conexion_y_el_estado_queda_desconectado()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var clave = (await GenerarAsync(s.Id)).Clave;
        (await Client.DeleteAsync($"{Base}/clave?sucursalId={s.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await ConexionAsync(clave)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        UsarToken(TokenHelper.ParaSucursal(s.Id));
        (await Client.GetFromJsonAsync<ClaveIntegracionEstadoDto>($"{Base}?sucursalId={s.Id}"))!.Conectada.Should().BeFalse();
    }

    [Theory]
    [InlineData("/api/turnos")]
    [InlineData("/api/clientes")]
    [InlineData("/api/servicios")]
    public async Task La_clave_no_sirve_para_las_direcciones_del_personal(string url)
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var clave = (await GenerarAsync(s.Id)).Clave;
        SinToken();
        var req = new HttpRequestMessage(HttpMethod.Get, url);
        req.Headers.Add("X-Api-Key", clave);
        (await Client.SendAsync(req)).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Usar_la_clave_registra_el_ultimo_uso()
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var clave = (await GenerarAsync(s.Id)).Clave;
        await ConexionAsync(clave);
        var guardada = await Db.ClavesIntegracion.AsNoTracking().SingleAsync(c => c.SucursalId == s.Id);
        guardada.UltimoUsoUtc.Should().NotBeNull();
    }
```

- [ ] **Step 2: Correr y ver que fallan**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~ClaveIntegracionHttpTests"`
Expected: FAIL en las pruebas nuevas, porque `/api/integracion/conexion` no existe (404). Las 4 de la tarea 4 siguen pasando.

- [ ] **Step 3: Esquema de autenticación**

```csharp
using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;
using TurneroApp.Application.Services;

namespace TurneroApp.Api.Services;

/// <summary>
/// Autentica con el encabezado X-Api-Key (clave de integración). El usuario resultante lleva el claim
/// "sucursalId", así los filtros por sucursal de AppDbContext se aplican solos.
/// Solo corre en las direcciones que lo piden ([Authorize(AuthenticationSchemes = Esquema)]).
/// </summary>
public class ClaveIntegracionAuthHandler : AuthenticationHandler<AuthenticationSchemeOptions>
{
    public const string Esquema = "ClaveIntegracion";
    public const string Encabezado = "X-Api-Key";
    public const string Rol = "Integracion";

    private readonly IServiceScopeFactory _scopes;

    public ClaveIntegracionAuthHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder,
        IServiceScopeFactory scopes) : base(options, logger, encoder) => _scopes = scopes;

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(Encabezado, out var valor) || string.IsNullOrWhiteSpace(valor))
            return AuthenticateResult.NoResult();

        // Conexión aparte: la del pedido todavía no conoce la sucursal y quedaría sin filtro
        using var scope = _scopes.CreateScope();
        var clave = await scope.ServiceProvider.GetRequiredService<ClaveIntegracionService>().ValidarAsync(valor.ToString());
        if (clave is null) return AuthenticateResult.Fail("Clave de integración inválida o revocada.");

        var identity = new ClaimsIdentity(
        [
            new Claim("sucursalId", clave.SucursalId.ToString()),
            new Claim("claveIntegracionId", clave.Id.ToString()),
            new Claim("proveedor", clave.Proveedor),
            new Claim(ClaimTypes.Role, Rol),
        ], Esquema);
        return AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Esquema));
    }
}
```

- [ ] **Step 4: Registrar el esquema en `Program.cs`**, encadenado a `.AddJwtBearer(...)`, después de su cierre `})`:

```csharp
    .AddScheme<AuthenticationSchemeOptions, ClaveIntegracionAuthHandler>(ClaveIntegracionAuthHandler.Esquema, null);
```

Agregar `using Microsoft.AspNetCore.Authentication;` y `using TurneroApp.Api.Services;` si faltan. El esquema por defecto sigue siendo JWT, así que `[Authorize]` sin esquema no acepta la clave.

- [ ] **Step 5: Controlador de integración**

```csharp
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TurneroApp.Api.Services;
using TurneroApp.Application.DTOs.Integracion;
using TurneroApp.Application.Interfaces;

namespace TurneroApp.Api.Controllers;

/// <summary>API para sistemas externos (PentaBot). Autentica con X-Api-Key y ve solo la sucursal de la clave.</summary>
[ApiController]
[Route("api/integracion")]
[Authorize(AuthenticationSchemes = ClaveIntegracionAuthHandler.Esquema)]
public class IntegracionController : ControllerBase
{
    private readonly ISucursalRepository _sucursales;

    public IntegracionController(ISucursalRepository sucursales) => _sucursales = sucursales;

    private Guid SucursalId => Guid.Parse(User.FindFirst("sucursalId")!.Value);

    /// <summary>Para conectar y para "Probar conexión": de qué sucursal es la clave.</summary>
    [HttpGet("conexion")]
    [ProducesResponseType(typeof(ConexionIntegracionDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> Conexion()
    {
        var s = await _sucursales.GetByIdAsync(SucursalId);
        if (s is null) return Unauthorized();
        return Ok(new ConexionIntegracionDto(s.Id, s.Nombre, s.Slug));
    }
}
```

- [ ] **Step 6: Correr y ver que pasan**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~ClaveIntegracionHttpTests"`
Expected: PASS (14 pruebas: 4 de gestión, 1 de conexión, 3 de 401, 1 de clave anterior, 1 de revocar, 3 de direcciones del personal y 1 de último uso)

- [ ] **Step 7: Correr todas las pruebas**

Run: `dotnet test TurneroApp.sln`
Expected: PASS. Ninguna prueba anterior se rompe: en particular las de autorización, aislamiento entre sucursales y límite de pedidos.

- [ ] **Step 8: Commit**

```bash
git add src/Api/Services/ClaveIntegracionAuthHandler.cs src/Api/Controllers/IntegracionController.cs src/Api/Program.cs tests/TurneroApp.IntegrationTests/Security/ClaveIntegracionHttpTests.cs
git commit -m "feat(integracion): autenticación con X-Api-Key y GET /api/integracion/conexion"
```

---

## Pantalla del turnero (hecha el 19/12, maqueta B: pasos guiados)

Repo `TurneroAPP/frontend/turnero-ui`, worktree `C:\JUAN RUIZ\Trabajos\integracion-turnero\turnero-ui`, rama `integracion-pentabot`.

- `src/api/integraciones.ts`: estado, generar y revocar.
- `src/components/admin/IntegracionPentaBot.tsx`: los tres pasos; muestra la clave una vez; revisa cada 5 s si PentaBot ya la usó; "Desconectar" y "Generar otra clave" piden confirmación; sin ser dueño ni administrativo se ve el estado sin botones.
- `src/pages/admin/Ajustes.tsx`: pestaña y sección "Integraciones".
- Verificado con capturas en computadora y celular (API simulada desde el navegador) y `npm run build`.

## Después de este plan

- **Paso 2:** las direcciones `/api/integracion/...` restantes (negocio, servicios, horarios, turnos).
