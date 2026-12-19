# Integración con el turnero — Paso 2: direcciones `/api/integracion/...` Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PentaBot, con la clave del paso 1, puede consultar el negocio, los servicios y los horarios libres de varios días, reservar, ver los turnos de un teléfono, cancelar y reprogramar, respetando la configuración de la sucursal.

**Architecture:**
- Un servicio nuevo, `IntegracionTurnosService`, reusa lo que ya existe:
  - `PublicoService.ObtenerSlotsAsync` para los horarios;
  - `TurnoService.CreateAsync` para reservar;
  - `TurnoService.CancelarPorTokenAsync` para cancelar, con sus emails y avisos;
  - `TurnoService.UpdateEstadoAsync` para reprogramar.
- Lo nuevo es lo que el chat necesita y la web no:
  - reglas de cancelación (permite y plazo);
  - revalidar el horario contra la lista de libres;
  - buscar clientes por teléfono sin importar el formato;
  - errores con código fijo, que el servicio lanza como `IntegracionTurnosException` y el controlador convierte en `{ codigo, mensaje }` con su estado HTTP.
- Los turnos del chat llevan `Origen = Chat` y el canal.

**Tech Stack:** .NET 8, EF Core 8 + Npgsql, xUnit + FluentAssertions, Testcontainers.

**Dónde:** worktree `C:\JUAN RUIZ\Trabajos\integracion-turnero\turnero-backend`, rama `integracion-pentabot`. Para compilar se usa `dotnet build TurneroApp.sln -m:1 -nodeReuse:false -p:UseSharedCompilation=false` y después `dotnet test ... --no-build`. Los dos proyectos de prueba dependen de la API: compilados en paralelo, se pisan el mismo archivo y la compilación falla con "being used by another process".

**Fechas:** el turnero guarda las horas como hora local del negocio, sin zona. La API de integración recibe y devuelve fechas sin zona, por ejemplo `2026-12-22T10:00:00`, que se interpretan en la hora del negocio. `zonaHoraria` en `/negocio` informa cuál es.

---

## Archivos

| Archivo | Qué hace |
|---|---|
| Modificar `src/Domain/Enums/OrigenTurno.cs` | `Chat = 5` |
| Modificar `src/Domain/Entities/Turno.cs` y `Infrastructure/Data/Configurations/TurnoConfiguration.cs` | `CanalOrigen` (WhatsApp, Instagram, Messenger) |
| Migración `AddTurnoCanalOrigen` | Columna nueva |
| Modificar `src/Application/Services/TurnoService.cs` (`CreateAsync`) | El modo de confirmación manual también aplica a `Chat`; guarda el canal |
| Modificar `src/Application/DTOs/Turno/CreateTurnoDto.cs` | `CanalOrigen` opcional |
| Modificar `src/Application/Services/PublicoService.cs` (`ObtenerSlotsAsync`) | Parámetro opcional `excluirTurnoId`, para reprogramar sin chocar con el propio turno |
| Crear `src/Application/Utilities/TelefonoHelper.cs` | Últimos 10 dígitos de un teléfono |
| Modificar `IClienteRepository` y `ClienteRepository` | `BuscarPorTelefonoFlexibleAsync` |
| Crear `src/Application/Exceptions/IntegracionTurnosException.cs` | Error con código y estado HTTP |
| Crear `src/Application/DTOs/Integracion/IntegracionTurnosDtos.cs` | Datos que entran y salen |
| Crear `src/Application/Services/IntegracionTurnosService.cs` | Toda la lógica de la integración |
| Modificar `src/Api/Controllers/IntegracionController.cs` | Las direcciones nuevas |
| Modificar `src/Api/Program.cs` | Registrar el servicio |
| Crear `tests/TurneroApp.Tests/Services/TelefonoHelperTests.cs` | Pruebas unitarias |
| Crear `tests/TurneroApp.IntegrationTests/Security/IntegracionTurnosHttpTests.cs` | Pruebas HTTP |
| Modificar (frontend) `turnero-ui/src/types/index.ts` | `OrigenTurno` suma `'Chat'` |

---

### Task 1: Teléfonos en cualquier formato

**Files:**
- Create: `src/Application/Utilities/TelefonoHelper.cs`
- Test: `tests/TurneroApp.Tests/Services/TelefonoHelperTests.cs`
- Modify: `src/Application/Interfaces/IClienteRepository.cs`, `src/Infrastructure/Repositories/ClienteRepository.cs`

- [ ] **Step 1: Prueba**

```csharp
using FluentAssertions;
using TurneroApp.Application.Utilities;
using Xunit;

namespace TurneroApp.Tests.Services;

public class TelefonoHelperTests
{
    [Theory]
    [InlineData("5493511234567", "3511234567")]     // WhatsApp: 54 9 + área + número
    [InlineData("+54 9 351 123-4567", "3511234567")]
    [InlineData("0351 15 123 4567", "1151234567")]  // el 15 no se interpreta: el bot pide el número sin 0 ni 15
    [InlineData("351-1234567", "3511234567")]
    [InlineData("12345", null)]                     // muy corto: no sirve para identificar
    [InlineData("", null)]
    public void UltimosDiez(string telefono, string? esperado) =>
        TelefonoHelper.UltimosDiez(telefono).Should().Be(esperado);
}
```

- [ ] **Step 2: Correr y ver que falla**

Run: `dotnet test tests/TurneroApp.Tests --filter "FullyQualifiedName~TelefonoHelperTests" -nodeReuse:false -p:UseSharedCompilation=false`
Expected: FAIL de compilación (`TelefonoHelper` no existe).

- [ ] **Step 3: Implementar**

```csharp
namespace TurneroApp.Application.Utilities;

/// <summary>
/// Los teléfonos llegan en formatos distintos ("5493511234567", "351-1234567"). Para reconocer a un cliente
/// se comparan los últimos 10 dígitos (código de área + número en Argentina).
/// </summary>
public static class TelefonoHelper
{
    public static string? UltimosDiez(string? telefono)
    {
        var digitos = new string((telefono ?? "").Where(char.IsDigit).ToArray());
        return digitos.Length < 10 ? null : digitos[^10..];
    }
}
```

- [ ] **Step 4: Búsqueda en el repositorio.** En `IClienteRepository`, debajo de `BuscarPorTelefonoAsync`:

```csharp
    /// <summary>Clientes de la sucursal cuyo teléfono termina en esos 10 dígitos, ignorando espacios, guiones y prefijos.</summary>
    Task<List<Cliente>> BuscarPorTelefonoFlexibleAsync(Guid sucursalId, string ultimosDiez);
```

En `ClienteRepository` (sumar `using System.Text.RegularExpressions;`):

```csharp
    public Task<List<Cliente>> BuscarPorTelefonoFlexibleAsync(Guid sucursalId, string ultimosDiez) =>
        _dbSet
            .Where(c => c.SucursalId == sucursalId && Regex.Replace(c.Telefono, "[^0-9]", "").EndsWith(ultimosDiez))
            .ToListAsync();
```

**Corrección al ejecutar:** Npgsql 8 **no** traduce `Regex.Replace`, y la consulta falla en tiempo de ejecución. Quedó así:

```csharp
            .Where(c => c.SucursalId == sucursalId &&
                        c.Telefono.Replace(" ", "").Replace("-", "").Replace("+", "").Replace("(", "")
                            .Replace(")", "").Replace(".", "").Replace("/", "").EndsWith(ultimosDiez))
```

- [ ] **Step 5: Correr las pruebas y compilar**

Run: `dotnet test tests/TurneroApp.Tests --filter "FullyQualifiedName~TelefonoHelperTests" -nodeReuse:false -p:UseSharedCompilation=false`
Expected: PASS (6 casos)

- [ ] **Step 6: Commit**

```bash
git add src/Application/Utilities/TelefonoHelper.cs tests/TurneroApp.Tests/Services/TelefonoHelperTests.cs src/Application/Interfaces/IClienteRepository.cs src/Infrastructure/Repositories/ClienteRepository.cs
git commit -m "feat(integracion): buscar clientes por teléfono sin importar el formato"
```

---

### Task 2: Origen "Chat", canal y modo de confirmación

**Files:**
- Modify: `src/Domain/Enums/OrigenTurno.cs`, `src/Domain/Entities/Turno.cs`, `src/Infrastructure/Data/Configurations/TurnoConfiguration.cs`, `src/Application/DTOs/Turno/CreateTurnoDto.cs`, `src/Application/Services/TurnoService.cs`
- Create: migración `AddTurnoCanalOrigen`

- [ ] **Step 1: Enum.** En `OrigenTurno`, después de `Manual = 4`:

```csharp
    Manual         = 4,
    /// <summary>Reservado por un bot de chat (PentaBot) a través de la API de integración.</summary>
    Chat           = 5
```

- [ ] **Step 2: Entidad.** En `Turno`, debajo de `Origen`:

```csharp
    /// <summary>Canal del chat cuando Origen = Chat: "WhatsApp", "Instagram" o "Messenger".</summary>
    public string? CanalOrigen { get; set; }
```

En `TurnoConfiguration.Configure`:

```csharp
        builder.Property(t => t.CanalOrigen).HasMaxLength(20);
```

- [ ] **Step 3: DTO de creación.** En `CreateTurnoDto`:

```csharp
    /// <summary>Canal del chat (solo para turnos con Origen = Chat).</summary>
    public string? CanalOrigen { get; set; }
```

- [ ] **Step 4: `TurnoService.CreateAsync`.** Reemplazar:

```csharp
        else if (origen == OrigenTurno.Web && modo == ModoConfirmacionTurnos.Manual)
```

por:

```csharp
        else if ((origen == OrigenTurno.Web || origen == OrigenTurno.Chat) && modo == ModoConfirmacionTurnos.Manual)
```

Y en el `new Turno { ... }` agregar `CanalOrigen = dto.CanalOrigen,` debajo de `Origen = origen,`.

La seña sigue siendo solo para `Web`: los servicios con seña se rechazan antes de llegar acá (tarea 4).

- [ ] **Step 5: Migración**

Run: `dotnet ef migrations add AddTurnoCanalOrigen --project src/Infrastructure --startup-project src/Api`
Expected: solo `AddColumn<string>("CanalOrigen", "turnos", maxLength: 20, nullable: true)`. El enum se guarda como int, así que no cambia el esquema.

- [ ] **Step 6: Compilar y correr las pruebas de turnos**

Run: `dotnet test TurneroApp.sln --filter "FullyQualifiedName~Turno" -nodeReuse:false -p:UseSharedCompilation=false`
Expected: PASS (las existentes siguen igual).

- [ ] **Step 7: Commit**

```bash
git add src/Domain src/Infrastructure/Data/Configurations/TurnoConfiguration.cs src/Infrastructure/Migrations src/Application/DTOs/Turno/CreateTurnoDto.cs src/Application/Services/TurnoService.cs
git commit -m "feat(integracion): origen Chat con canal; el modo manual también aplica al chat"
```

---

### Task 3: Horarios sin contar el propio turno

**Files:**
- Modify: `src/Application/Services/PublicoService.cs`

- [ ] **Step 1:** En la firma del método por slug, sumar el parámetro opcional:

```csharp
    public async Task<List<SlotDisponibleDto>> ObtenerSlotsAsync(
        string slug, DateOnly fecha, Guid servicioId, Guid? excluirTurnoId = null)
```

Y al cargar los turnos del día:

```csharp
        var turnosDelDia = (await _turnoRepo.GetActivosSucursalEnRangoAsync(sucursal.Id, diaInicio, diaFin))
            .Where(t => t.Id != excluirTurnoId)
            .ToList();
```

La sobrecarga por `sucursalId` no cambia.

- [ ] **Step 2: Compilar y correr las pruebas de horarios**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~Slots" -nodeReuse:false -p:UseSharedCompilation=false`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/Application/Services/PublicoService.cs
git commit -m "feat(integracion): horarios libres pueden ignorar un turno (para reprogramar)"
```

---

### Task 4: Servicio de integración (pruebas HTTP primero)

**Files:**
- Create: `src/Application/Exceptions/IntegracionTurnosException.cs`
- Create: `src/Application/DTOs/Integracion/IntegracionTurnosDtos.cs`
- Create: `src/Application/Services/IntegracionTurnosService.cs`
- Modify: `src/Api/Controllers/IntegracionController.cs`, `src/Api/Program.cs`
- Test: `tests/TurneroApp.IntegrationTests/Security/IntegracionTurnosHttpTests.cs`

- [ ] **Step 1: Error con código**

```csharp
namespace TurneroApp.Application.Exceptions;

/// <summary>Error de la API de integración: un código fijo para que PentaBot sepa qué explicar, y el estado HTTP.</summary>
public class IntegracionTurnosException : Exception
{
    public string Codigo { get; }
    public int Status { get; }

    public IntegracionTurnosException(string codigo, string mensaje, int status = 422) : base(mensaje)
    {
        Codigo = codigo;
        Status = status;
    }

    public const string ServicioNoEncontrado = "servicio_no_encontrado";
    public const string TurnoNoEncontrado = "turno_no_encontrado";
    public const string RequiereSena = "requiere_sena";
    public const string HorarioNoDisponible = "horario_no_disponible";
    public const string CancelacionNoPermitida = "cancelacion_no_permitida";
    public const string FueraDePlazo = "fuera_de_plazo";
    public const string TurnoNoModificable = "turno_no_modificable";
    public const string DatosInvalidos = "datos_invalidos";
    public const string NegocioNoDisponible = "negocio_no_disponible";
}
```

- [ ] **Step 2: DTOs**

```csharp
using System.ComponentModel.DataAnnotations;
using TurneroApp.Application.DTOs.Ajustes;

namespace TurneroApp.Application.DTOs.Integracion;

public record ErrorIntegracionDto(string Codigo, string Mensaje);

public record NegocioIntegracionDto(
    Guid SucursalId, string Nombre, string Slug, string Moneda, string ZonaHoraria,
    string Direccion, string Telefono,
    Dictionary<string, HorarioDiaDto> Horarios,
    bool PermiteCancelacionCliente, int HorasMinimasCancelacion,
    string ModoConfirmacion, int MinutosAnticipacionMinima, int DiasMaximosReserva);

public record ProfesionalIntegracionDto(Guid Id, string Nombre);

/// <summary>Dias vacío = todos los días que abre el negocio.</summary>
public record ServicioIntegracionDto(
    Guid Id, string Nombre, string Descripcion, decimal Precio, int DuracionMin, bool RequiereSena,
    List<string> Dias, List<ProfesionalIntegracionDto> Profesionales);

public record HorarioLibreDto(string Hora, List<ProfesionalIntegracionDto> Profesionales);

public record DiaHorariosDto(string Fecha, List<HorarioLibreDto> Horarios);

public class ReservarTurnoIntegracionDto
{
    [Required, MaxLength(100)] public string Nombre { get; set; } = "";
    [MaxLength(100)] public string? Apellido { get; set; }
    [Required, MaxLength(20)] public string Telefono { get; set; } = "";
    [Required] public Guid ServicioId { get; set; }
    [Required] public Guid ProfesionalId { get; set; }
    [Required] public DateTime FechaHoraInicio { get; set; }
    [Required, RegularExpression("^(WhatsApp|Instagram|Messenger)$")] public string Canal { get; set; } = "";
}

public class ReprogramarTurnoIntegracionDto
{
    [Required] public DateTime FechaHoraInicio { get; set; }
    [Required] public Guid ProfesionalId { get; set; }
}

public record TurnoIntegracionDto(
    Guid Id, Guid ServicioId, string ServicioNombre, Guid ProfesionalId, string ProfesionalNombre,
    DateTime FechaHoraInicio, DateTime FechaHoraFin, string Estado, decimal Precio);
```

- [ ] **Step 3: Pruebas HTTP**

```csharp
using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using TurneroApp.Application.DTOs.Integracion;
using TurneroApp.Domain.Entities;
using TurneroApp.Domain.Enums;
using TurneroApp.IntegrationTests.Helpers;
using TurneroApp.IntegrationTests.Infrastructure;
using Xunit;

namespace TurneroApp.IntegrationTests.Security;

/// <summary>La API de integración que usa PentaBot: negocio, servicios, horarios y turnos.</summary>
[Collection("HttpTests")]
public class IntegracionTurnosHttpTests : HttpIntegrationTestBase
{
    public IntegracionTurnosHttpTests(HttpTestFixture factory) : base(factory) { }

    /// <summary>Un día hábil futuro (para que la anticipación mínima no moleste) y su nombre en la configuración.</summary>
    private static readonly DateOnly Dia = ProximoLunes();
    private static DateOnly ProximoLunes()
    {
        var d = DateOnly.FromDateTime(DateTime.Now).AddDays(1);
        while (d.DayOfWeek != DayOfWeek.Monday) d = d.AddDays(1);
        return d;
    }
    private static DateTime A(int hora, int min = 0) => Dia.ToDateTime(new TimeOnly(hora, min));

    private record Negocio(Sucursal Sucursal, Servicio Servicio, Usuario Ana, Usuario Beto, string Clave);

    /// <summary>Sucursal abierta los lunes 9 a 12, un servicio de 60 min y dos profesionales; devuelve también la clave.</summary>
    private async Task<Negocio> SeedNegocioAsync(bool permiteCancelar = true, int horasMinimas = 24,
        ModoConfirmacionTurnos modo = ModoConfirmacionTurnos.Automatico, bool requiereSena = false)
    {
        var s = await SeedHelper.SeedSucursalAsync(Db);
        var config = await SeedHelper.SeedConfiguracionAsync(Db, s.Id, SeedHelper.HorarioJson("Lunes", "09:00", "12:00"));
        config.PermiteCancelacionCliente = permiteCancelar;
        config.HorasMinimasCancelacion = horasMinimas;
        config.ModoConfirmacionTurnos = modo;
        var servicio = await SeedHelper.SeedServicioAsync(Db, s.Id, duracionAgendaMin: 60);
        servicio.Nombre = "Corte";
        servicio.RequiereSena = requiereSena;
        if (requiereSena) { servicio.TipoSena = TipoSena.Fija; servicio.ValorSena = 1000m; }
        await Db.SaveChangesAsync();

        var ana = await SeedHelper.SeedProfesionalAsync(Db); ana.Nombre = "Ana"; ana.Apellido = "Paz";
        var beto = await SeedHelper.SeedProfesionalAsync(Db); beto.Nombre = "Beto"; beto.Apellido = "Ruiz";
        await Db.SaveChangesAsync();
        await SeedHelper.SeedUsuarioSucursalRolAsync(Db, s.Id, ana.Id);
        await SeedHelper.SeedUsuarioSucursalRolAsync(Db, s.Id, beto.Id);

        UsarToken(TokenHelper.ParaSucursal(s.Id));
        var r = await Client.PostAsync($"/api/integraciones/pentabot/clave?sucursalId={s.Id}", null);
        var clave = (await r.Content.ReadFromJsonAsync<ClaveIntegracionGeneradaDto>())!.Clave;
        SinToken();
        return new Negocio(s, servicio, ana, beto, clave);
    }

    private HttpRequestMessage Pedido(HttpMethod metodo, string url, string clave, object? body = null)
    {
        var req = new HttpRequestMessage(metodo, url);
        req.Headers.Add("X-Api-Key", clave);
        if (body is not null) req.Content = JsonContent.Create(body);
        return req;
    }

    private async Task<T> GetAsync<T>(string url, string clave)
    {
        var r = await Client.SendAsync(Pedido(HttpMethod.Get, url, clave));
        r.StatusCode.Should().Be(HttpStatusCode.OK, await r.Content.ReadAsStringAsync());
        return (await r.Content.ReadFromJsonAsync<T>())!;
    }

    private Task<HttpResponseMessage> ReservarAsync(Negocio n, DateTime inicio, Guid profesionalId, string telefono = "5493511234567") =>
        Client.SendAsync(Pedido(HttpMethod.Post, "/api/integracion/turnos", n.Clave, new
        {
            nombre = "Lucía", telefono, servicioId = n.Servicio.Id, profesionalId, fechaHoraInicio = inicio, canal = "WhatsApp",
        }));

    private static async Task<string> CodigoAsync(HttpResponseMessage r) =>
        (await r.Content.ReadFromJsonAsync<ErrorIntegracionDto>())!.Codigo;

    [Fact]
    public async Task Negocio_devuelve_reglas_y_horarios()
    {
        var n = await SeedNegocioAsync(permiteCancelar: true, horasMinimas: 12);
        var negocio = await GetAsync<NegocioIntegracionDto>("/api/integracion/negocio", n.Clave);
        negocio.SucursalId.Should().Be(n.Sucursal.Id);
        negocio.PermiteCancelacionCliente.Should().BeTrue();
        negocio.HorasMinimasCancelacion.Should().Be(12);
        negocio.ZonaHoraria.Should().Be("America/Argentina/Buenos_Aires");
        negocio.Horarios.Should().ContainKey("Lunes");
    }

    [Fact]
    public async Task Servicios_con_sus_profesionales()
    {
        var n = await SeedNegocioAsync();
        var servicios = await GetAsync<List<ServicioIntegracionDto>>("/api/integracion/servicios", n.Clave);
        var corte = servicios.Single(s => s.Id == n.Servicio.Id);
        corte.DuracionMin.Should().Be(60);
        corte.Profesionales.Select(p => p.Nombre).Should().BeEquivalentTo(["Ana Paz", "Beto Ruiz"]);
    }

    [Fact]
    public async Task Horarios_agrupados_con_todos_los_profesionales_libres()
    {
        var n = await SeedNegocioAsync();
        var cliente = await SeedHelper.SeedClienteAsync(Db, n.Sucursal.Id);
        await SeedHelper.SeedTurnoAsync(Db, n.Sucursal.Id, cliente.Id, n.Servicio.Id, n.Ana.Id, A(9), 60);

        var dias = await GetAsync<List<DiaHorariosDto>>(
            $"/api/integracion/horarios?servicioId={n.Servicio.Id}&desde={Dia:yyyy-MM-dd}&dias=1", n.Clave);
        var lunes = dias.Single();
        lunes.Fecha.Should().Be(Dia.ToString("yyyy-MM-dd"));
        lunes.Horarios.Select(h => h.Hora).Should().Equal("09:00", "10:00", "11:00");
        lunes.Horarios[0].Profesionales.Select(p => p.Nombre).Should().Equal("Beto Ruiz");   // Ana ocupada a las 9
        lunes.Horarios[1].Profesionales.Should().HaveCount(2);

        var soloAna = await GetAsync<List<DiaHorariosDto>>(
            $"/api/integracion/horarios?servicioId={n.Servicio.Id}&desde={Dia:yyyy-MM-dd}&dias=1&profesionalId={n.Ana.Id}", n.Clave);
        soloAna.Single().Horarios.Select(h => h.Hora).Should().Equal("10:00", "11:00");
    }

    [Fact]
    public async Task Reservar_crea_el_turno_con_origen_chat_y_lo_encuentra_por_telefono()
    {
        var n = await SeedNegocioAsync();
        var r = await ReservarAsync(n, A(10), n.Ana.Id, telefono: "5493511234567");
        r.StatusCode.Should().Be(HttpStatusCode.OK, await r.Content.ReadAsStringAsync());
        var turno = (await r.Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;
        turno.Estado.Should().Be("Confirmado");
        turno.ProfesionalNombre.Should().Be("Ana Paz");

        var guardado = await Db.Turnos.AsNoTracking().SingleAsync(t => t.Id == turno.Id);
        guardado.Origen.Should().Be(OrigenTurno.Chat);
        guardado.CanalOrigen.Should().Be("WhatsApp");

        // Mismo cliente aunque el teléfono venga en otro formato
        var turnos = await GetAsync<List<TurnoIntegracionDto>>("/api/integracion/turnos?telefono=351-123-4567", n.Clave);
        turnos.Select(t => t.Id).Should().Equal(turno.Id);
    }

    [Fact]
    public async Task Reservar_reusa_el_cliente_existente_aunque_su_telefono_tenga_otro_formato()
    {
        var n = await SeedNegocioAsync();
        var cliente = await SeedHelper.SeedClienteAsync(Db, n.Sucursal.Id);
        cliente.Telefono = "351 123-4567";
        await Db.SaveChangesAsync();

        (await ReservarAsync(n, A(10), n.Ana.Id, telefono: "5493511234567")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await Db.Clientes.AsNoTracking().CountAsync(c => c.SucursalId == n.Sucursal.Id)).Should().Be(1);
    }

    [Fact]
    public async Task Con_modo_manual_el_turno_queda_pendiente()
    {
        var n = await SeedNegocioAsync(modo: ModoConfirmacionTurnos.Manual);
        var turno = (await (await ReservarAsync(n, A(10), n.Ana.Id)).Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;
        turno.Estado.Should().Be("Pendiente");
    }

    [Fact]
    public async Task Reservar_un_horario_ocupado_o_fuera_de_horario_responde_409()
    {
        var n = await SeedNegocioAsync();
        (await ReservarAsync(n, A(10), n.Ana.Id)).StatusCode.Should().Be(HttpStatusCode.OK);

        var ocupado = await ReservarAsync(n, A(10), n.Ana.Id, telefono: "5493519999999");
        ocupado.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodigoAsync(ocupado)).Should().Be("horario_no_disponible");

        var cerrado = await ReservarAsync(n, A(15), n.Beto.Id);
        cerrado.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Un_servicio_con_sena_no_se_reserva_por_chat()
    {
        var n = await SeedNegocioAsync(requiereSena: true);
        var r = await ReservarAsync(n, A(10), n.Ana.Id);
        r.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        (await CodigoAsync(r)).Should().Be("requiere_sena");
    }

    [Fact]
    public async Task Cancelar_respeta_si_el_negocio_lo_permite()
    {
        var n = await SeedNegocioAsync(permiteCancelar: false);
        var turno = (await (await ReservarAsync(n, A(10), n.Ana.Id)).Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;
        var r = await Client.SendAsync(Pedido(HttpMethod.Post, $"/api/integracion/turnos/{turno.Id}/cancelar", n.Clave));
        r.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        (await CodigoAsync(r)).Should().Be("cancelacion_no_permitida");
    }

    [Fact]
    public async Task Cancelar_respeta_las_horas_minimas()
    {
        var n = await SeedNegocioAsync(horasMinimas: 24 * 30);   // un mes: el próximo lunes queda adentro del plazo
        var turno = (await (await ReservarAsync(n, A(10), n.Ana.Id)).Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;
        var r = await Client.SendAsync(Pedido(HttpMethod.Post, $"/api/integracion/turnos/{turno.Id}/cancelar", n.Clave));
        (await CodigoAsync(r)).Should().Be("fuera_de_plazo");
    }

    [Fact]
    public async Task Cancelar_dentro_de_las_reglas_libera_el_horario()
    {
        var n = await SeedNegocioAsync(horasMinimas: 1);
        var turno = (await (await ReservarAsync(n, A(10), n.Ana.Id)).Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;
        var r = await Client.SendAsync(Pedido(HttpMethod.Post, $"/api/integracion/turnos/{turno.Id}/cancelar", n.Clave));
        r.StatusCode.Should().Be(HttpStatusCode.OK, await r.Content.ReadAsStringAsync());
        (await r.Content.ReadFromJsonAsync<TurnoIntegracionDto>())!.Estado.Should().Be("CanceladoCliente");
        (await GetAsync<List<TurnoIntegracionDto>>("/api/integracion/turnos?telefono=5493511234567", n.Clave)).Should().BeEmpty();
    }

    [Fact]
    public async Task Reprogramar_mueve_el_turno_aunque_se_superponga_con_su_horario_anterior()
    {
        var n = await SeedNegocioAsync(horasMinimas: 1);
        var turno = (await (await ReservarAsync(n, A(10), n.Ana.Id)).Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;

        var r = await Client.SendAsync(Pedido(HttpMethod.Post, $"/api/integracion/turnos/{turno.Id}/reprogramar", n.Clave,
            new { fechaHoraInicio = A(11), profesionalId = n.Ana.Id }));
        r.StatusCode.Should().Be(HttpStatusCode.OK, await r.Content.ReadAsStringAsync());
        (await r.Content.ReadFromJsonAsync<TurnoIntegracionDto>())!.FechaHoraInicio.Should().Be(A(11));

        var ocupado = await Client.SendAsync(Pedido(HttpMethod.Post, $"/api/integracion/turnos/{turno.Id}/reprogramar", n.Clave,
            new { fechaHoraInicio = A(15), profesionalId = n.Ana.Id }));
        (await CodigoAsync(ocupado)).Should().Be("horario_no_disponible");
    }

    [Fact]
    public async Task No_se_ven_ni_se_tocan_turnos_de_otra_sucursal()
    {
        var mia = await SeedNegocioAsync();
        var otra = await SeedNegocioAsync();
        var turnoAjeno = (await (await ReservarAsync(otra, A(10), otra.Ana.Id)).Content.ReadFromJsonAsync<TurnoIntegracionDto>())!;

        (await Client.SendAsync(Pedido(HttpMethod.Get, $"/api/integracion/turnos/{turnoAjeno.Id}", mia.Clave)))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await Client.SendAsync(Pedido(HttpMethod.Post, $"/api/integracion/turnos/{turnoAjeno.Id}/cancelar", mia.Clave)))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await GetAsync<List<TurnoIntegracionDto>>("/api/integracion/turnos?telefono=5493511234567", mia.Clave)).Should().BeEmpty();
    }
}
```

- [ ] **Step 4: Correr y ver que fallan**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~IntegracionTurnosHttpTests" -nodeReuse:false -p:UseSharedCompilation=false`
Expected: FAIL de compilación (faltan DTOs) o 404 (faltan direcciones).

- [ ] **Step 5: Servicio**

```csharp
using System.Text.Json;
using TurneroApp.Application.DTOs.Ajustes;
using TurneroApp.Application.DTOs.Integracion;
using TurneroApp.Application.DTOs.Turno;
using TurneroApp.Application.Exceptions;
using TurneroApp.Application.Interfaces;
using TurneroApp.Application.Utilities;
using TurneroApp.Domain.Entities;
using TurneroApp.Domain.Enums;

namespace TurneroApp.Application.Services;

/// <summary>
/// Lo que PentaBot necesita del turnero. Reusa el cálculo de horarios, la creación, la cancelación por enlace
/// y la reprogramación existentes; suma las reglas que en la web resuelve la pantalla.
/// </summary>
public class IntegracionTurnosService
{
    public const string ZonaHoraria = "America/Argentina/Buenos_Aires";
    public const int MaxDiasPorConsulta = 14;

    private static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = true };
    private static readonly EstadoTurno[] Activos = [EstadoTurno.Pendiente, EstadoTurno.Confirmado, EstadoTurno.PendientePago, EstadoTurno.Reprogramado];

    private readonly ISucursalRepository _sucursales;
    private readonly IServicioRepository _servicios;
    private readonly IUsuarioSucursalRolRepository _usrs;
    private readonly IClienteRepository _clientes;
    private readonly ITurnoRepository _turnos;
    private readonly PublicoService _publico;
    private readonly TurnoService _turnoService;

    public IntegracionTurnosService(ISucursalRepository sucursales, IServicioRepository servicios, IUsuarioSucursalRolRepository usrs,
        IClienteRepository clientes, ITurnoRepository turnos, PublicoService publico, TurnoService turnoService)
    {
        _sucursales = sucursales; _servicios = servicios; _usrs = usrs; _clientes = clientes;
        _turnos = turnos; _publico = publico; _turnoService = turnoService;
    }

    // ── Negocio y servicios ──────────────────────────────────────────────────

    public async Task<NegocioIntegracionDto> NegocioAsync(Guid sucursalId)
    {
        var s = await _sucursales.GetByIdConConfiguracionAsync(sucursalId)
            ?? throw new IntegracionTurnosException(IntegracionTurnosException.NegocioNoDisponible, "La sucursal no existe.", 404);
        var c = s.ConfiguracionSucursal;
        var horarios = string.IsNullOrWhiteSpace(c?.HorariosAtencionJson) || c!.HorariosAtencionJson == "{}"
            ? AjustesService.HorariosDefault
            : JsonSerializer.Deserialize<Dictionary<string, HorarioDiaDto>>(c.HorariosAtencionJson, Json) ?? AjustesService.HorariosDefault;
        return new NegocioIntegracionDto(
            s.Id, s.Nombre, s.Slug, s.Moneda, ZonaHoraria, s.Direccion, s.Telefono, horarios,
            c?.PermiteCancelacionCliente ?? false, c?.HorasMinimasCancelacion ?? 0,
            (c?.ModoConfirmacionTurnos ?? ModoConfirmacionTurnos.Automatico).ToString(),
            c?.MinutosAnticipacionMinimaReserva ?? 60, c?.DiasMaximosReservaFutura ?? 30);
    }

    public async Task<List<ServicioIntegracionDto>> ServiciosAsync(Guid sucursalId)
    {
        var servicios = await _servicios.GetBySucursalAsync(sucursalId);
        var profesionales = (await _usrs.GetBySucursalAsync(sucursalId))
            .Where(u => u.Estado == EstadoUsuario.Activo && (u.Rol == RolUsuario.Profesional || u.Rol == RolUsuario.Administrativo))
            .ToList();
        var result = new List<ServicioIntegracionDto>();
        foreach (var s in servicios)
        {
            var conDias = await _servicios.GetByIdConDiasAsync(s.Id) ?? s;
            var quienes = profesionales
                .Where(u => u.Servicios.Count == 0 || u.Servicios.Any(x => x.ServicioId == s.Id))
                .Select(u => new ProfesionalIntegracionDto(u.UsuarioId, $"{u.Usuario.Nombre} {u.Usuario.Apellido}".Trim()))
                .OrderBy(p => p.Nombre).ToList();
            result.Add(new ServicioIntegracionDto(s.Id, s.Nombre, s.Descripcion, s.Precio, s.DuracionClienteMin, s.RequiereSena,
                conDias.DiasDisponibles.OrderBy(d => d.DiaSemana).Select(d => d.DiaSemana.ToString()).ToList(), quienes));
        }
        return result;
    }

    // ── Horarios ─────────────────────────────────────────────────────────────

    public async Task<List<DiaHorariosDto>> HorariosAsync(Guid sucursalId, Guid servicioId, DateOnly desde, int dias,
        Guid? profesionalId, Guid? excluirTurnoId = null)
    {
        var s = await _sucursales.GetByIdConConfiguracionAsync(sucursalId)
            ?? throw new IntegracionTurnosException(IntegracionTurnosException.NegocioNoDisponible, "La sucursal no existe.", 404);
        if (await _servicios.GetByIdAsync(servicioId) is not { } servicio || servicio.SucursalId != sucursalId)
            throw new IntegracionTurnosException(IntegracionTurnosException.ServicioNoEncontrado, "El servicio no existe.", 404);

        var hoy = DateOnly.FromDateTime(DateTime.Now);
        if (desde < hoy) desde = hoy;
        var maxDias = s.ConfiguracionSucursal?.DiasMaximosReservaFutura ?? 30;
        var hasta = maxDias > 0 ? hoy.AddDays(maxDias) : hoy.AddDays(365);
        dias = Math.Clamp(dias, 1, MaxDiasPorConsulta);

        var result = new List<DiaHorariosDto>();
        for (var d = desde; d < desde.AddDays(dias) && d <= hasta; d = d.AddDays(1))
        {
            var slots = await _publico.ObtenerSlotsAsync(s.Slug, d, servicioId, excluirTurnoId);
            var horarios = slots
                .Where(x => profesionalId is null || x.ProfesionalId == profesionalId.ToString())
                .GroupBy(x => x.Hora)
                .Select(g => new HorarioLibreDto(g.Key, g.Select(x => new ProfesionalIntegracionDto(Guid.Parse(x.ProfesionalId), x.ProfesionalNombre)).ToList()))
                .OrderBy(h => h.Hora)
                .ToList();
            if (horarios.Count > 0) result.Add(new DiaHorariosDto(d.ToString("yyyy-MM-dd"), horarios));
        }
        return result;
    }

    /// <summary>Lanza horario_no_disponible si ese profesional no está libre a esa hora (con todas las reglas del negocio).</summary>
    private async Task ValidarHorarioLibreAsync(Guid sucursalId, Guid servicioId, DateTime inicio, Guid profesionalId, Guid? excluirTurnoId = null)
    {
        var dia = await HorariosAsync(sucursalId, servicioId, DateOnly.FromDateTime(inicio), 1, profesionalId, excluirTurnoId);
        var hora = inicio.ToString("HH:mm");
        if (!dia.Any(d => d.Horarios.Any(h => h.Hora == hora)))
            throw new IntegracionTurnosException(IntegracionTurnosException.HorarioNoDisponible,
                "Ese horario ya no está disponible.", 409);
    }

    // ── Turnos ───────────────────────────────────────────────────────────────

    public async Task<TurnoIntegracionDto> ReservarAsync(Guid sucursalId, ReservarTurnoIntegracionDto dto)
    {
        var ultimosDiez = TelefonoHelper.UltimosDiez(dto.Telefono)
            ?? throw new IntegracionTurnosException(IntegracionTurnosException.DatosInvalidos, "El teléfono no es válido.", 400);
        if (await _servicios.GetByIdAsync(dto.ServicioId) is not { } servicio || servicio.SucursalId != sucursalId)
            throw new IntegracionTurnosException(IntegracionTurnosException.ServicioNoEncontrado, "El servicio no existe.", 404);
        if (servicio.RequiereSena)
            throw new IntegracionTurnosException(IntegracionTurnosException.RequiereSena,
                "Este servicio pide seña: se reserva desde la web del negocio.");

        await ValidarHorarioLibreAsync(sucursalId, dto.ServicioId, dto.FechaHoraInicio, dto.ProfesionalId);

        var cliente = (await _clientes.BuscarPorTelefonoFlexibleAsync(sucursalId, ultimosDiez)).FirstOrDefault();
        if (cliente is null)
        {
            cliente = new Cliente
            {
                Id = Guid.NewGuid(), SucursalId = sucursalId, Nombre = dto.Nombre.Trim(),
                Apellido = string.IsNullOrWhiteSpace(dto.Apellido) ? "-" : dto.Apellido.Trim(),
                Telefono = dto.Telefono.Trim(), Activo = true,
            };
            await _clientes.AddAsync(cliente);
            await _clientes.SaveChangesAsync();
        }

        try
        {
            var creado = await _turnoService.CreateAsync(new CreateTurnoDto
            {
                SucursalId = sucursalId, ClienteId = cliente.Id, ServicioId = dto.ServicioId,
                ProfesionalId = dto.ProfesionalId, FechaHoraInicio = dto.FechaHoraInicio, CanalOrigen = dto.Canal,
            }, OrigenTurno.Chat);
            return await TurnoAsync(sucursalId, creado.Id);
        }
        catch (SuscripcionVencidaException ex)
        {
            throw new IntegracionTurnosException(IntegracionTurnosException.NegocioNoDisponible, ex.Message, 402);
        }
        catch (InvalidOperationException ex) when (ex.Message.Contains("ya tiene un turno"))
        {
            throw new IntegracionTurnosException(IntegracionTurnosException.HorarioNoDisponible, "Ese horario ya no está disponible.", 409);
        }
        catch (InvalidOperationException ex)
        {
            throw new IntegracionTurnosException(IntegracionTurnosException.DatosInvalidos, ex.Message);
        }
    }

    /// <summary>Próximos turnos activos de un teléfono (en cualquier formato).</summary>
    public async Task<List<TurnoIntegracionDto>> TurnosDeTelefonoAsync(Guid sucursalId, string telefono)
    {
        var ultimosDiez = TelefonoHelper.UltimosDiez(telefono);
        if (ultimosDiez is null) return [];
        var ahora = DateTime.Now;
        var result = new List<TurnoIntegracionDto>();
        foreach (var c in await _clientes.BuscarPorTelefonoFlexibleAsync(sucursalId, ultimosDiez))
            result.AddRange((await _turnos.GetByClienteAsync(c.Id))
                .Where(t => t.SucursalId == sucursalId && t.FechaHoraInicio >= ahora && Activos.Contains(t.Estado))
                .Select(Map));
        return result.OrderBy(t => t.FechaHoraInicio).ToList();
    }

    public async Task<TurnoIntegracionDto> TurnoAsync(Guid sucursalId, Guid turnoId) => Map(await TurnoDeLaSucursalAsync(sucursalId, turnoId));

    public async Task<TurnoIntegracionDto> CancelarAsync(Guid sucursalId, Guid turnoId)
    {
        var turno = await TurnoDeLaSucursalAsync(sucursalId, turnoId);
        await ValidarQueSePuedeModificarAsync(sucursalId, turno);
        await _turnoService.CancelarPorTokenAsync(turno.TokenGestion);
        return await TurnoAsync(sucursalId, turnoId);
    }

    public async Task<TurnoIntegracionDto> ReprogramarAsync(Guid sucursalId, Guid turnoId, ReprogramarTurnoIntegracionDto dto)
    {
        var turno = await TurnoDeLaSucursalAsync(sucursalId, turnoId);
        await ValidarQueSePuedeModificarAsync(sucursalId, turno);
        await ValidarHorarioLibreAsync(sucursalId, turno.ServicioId, dto.FechaHoraInicio, dto.ProfesionalId, turno.Id);
        try
        {
            await _turnoService.UpdateEstadoAsync(turno.Id, new UpdateTurnoDto
            {
                Estado = turno.Estado, FechaHoraInicio = dto.FechaHoraInicio, ProfesionalId = dto.ProfesionalId,
            });
        }
        catch (InvalidOperationException)
        {
            throw new IntegracionTurnosException(IntegracionTurnosException.HorarioNoDisponible, "Ese horario ya no está disponible.", 409);
        }
        return await TurnoAsync(sucursalId, turnoId);
    }

    // ── Ayudas ───────────────────────────────────────────────────────────────

    private async Task<Turno> TurnoDeLaSucursalAsync(Guid sucursalId, Guid turnoId)
    {
        var turno = await _turnos.GetByIdConRelacionesAsync(turnoId);
        if (turno is null || turno.SucursalId != sucursalId)
            throw new IntegracionTurnosException(IntegracionTurnosException.TurnoNoEncontrado, "El turno no existe.", 404);
        return turno;
    }

    /// <summary>Reglas del negocio para que el cliente cancele o reprograme por su cuenta.</summary>
    private async Task ValidarQueSePuedeModificarAsync(Guid sucursalId, Turno turno)
    {
        if (!Activos.Contains(turno.Estado) || turno.FechaHoraInicio < DateTime.Now)
            throw new IntegracionTurnosException(IntegracionTurnosException.TurnoNoModificable,
                "Este turno ya no se puede modificar.");
        var config = (await _sucursales.GetByIdConConfiguracionAsync(sucursalId))?.ConfiguracionSucursal;
        if (config is null || !config.PermiteCancelacionCliente)
            throw new IntegracionTurnosException(IntegracionTurnosException.CancelacionNoPermitida,
                "El negocio no permite cancelar o cambiar turnos por esta vía.");
        if (turno.FechaHoraInicio - DateTime.Now < TimeSpan.FromHours(config.HorasMinimasCancelacion))
            throw new IntegracionTurnosException(IntegracionTurnosException.FueraDePlazo,
                $"Los turnos se pueden cancelar o cambiar hasta {config.HorasMinimasCancelacion} h antes.");
    }

    private static TurnoIntegracionDto Map(Turno t) => new(
        t.Id, t.ServicioId, t.Servicio?.Nombre ?? "", t.ProfesionalId,
        t.Profesional is null ? "" : $"{t.Profesional.Nombre} {t.Profesional.Apellido}".Trim(),
        t.FechaHoraInicio, t.FechaHoraFin, t.Estado.ToString(), t.PrecioServicio);
}
```

`SuscripcionVencidaException` es la que ya usa `PublicoController`, y `AjustesService.HorariosDefault` es la que ya usa `PublicoService`. Si alguno de los dos no fuera accesible, se ajusta el `using` o la visibilidad, sin cambiar la lógica.

- [ ] **Step 6: Registro.** En `Program.cs`, junto a `ClaveIntegracionService`:

```csharp
builder.Services.AddScoped<IntegracionTurnosService>();
```

- [ ] **Step 7: Direcciones.** En `IntegracionController`, sumar `IntegracionTurnosService _turnos` al constructor y estas acciones:

```csharp
    private async Task<IActionResult> Ejecutar<T>(Func<Task<T>> accion)
    {
        try { return Ok(await accion()); }
        catch (IntegracionTurnosException ex)
        {
            return StatusCode(ex.Status, new ErrorIntegracionDto(ex.Codigo, ex.Message));
        }
    }

    [HttpGet("negocio")]
    public Task<IActionResult> Negocio() => Ejecutar(() => _turnos.NegocioAsync(SucursalId));

    [HttpGet("servicios")]
    public Task<IActionResult> Servicios() => Ejecutar(() => _turnos.ServiciosAsync(SucursalId));

    [HttpGet("horarios")]
    public Task<IActionResult> Horarios([FromQuery] Guid servicioId, [FromQuery] string? desde, [FromQuery] int dias = 7, [FromQuery] Guid? profesionalId = null)
    {
        var inicio = DateOnly.TryParse(desde, out var d) ? d : DateOnly.FromDateTime(DateTime.Now);
        return Ejecutar(() => _turnos.HorariosAsync(SucursalId, servicioId, inicio, dias, profesionalId));
    }

    [HttpPost("turnos")]
    public Task<IActionResult> Reservar([FromBody] ReservarTurnoIntegracionDto dto) => Ejecutar(() => _turnos.ReservarAsync(SucursalId, dto));

    [HttpGet("turnos")]
    public Task<IActionResult> TurnosDeTelefono([FromQuery] string telefono) => Ejecutar(() => _turnos.TurnosDeTelefonoAsync(SucursalId, telefono));

    [HttpGet("turnos/{id:guid}")]
    public Task<IActionResult> Turno(Guid id) => Ejecutar(() => _turnos.TurnoAsync(SucursalId, id));

    [HttpPost("turnos/{id:guid}/cancelar")]
    public Task<IActionResult> Cancelar(Guid id) => Ejecutar(() => _turnos.CancelarAsync(SucursalId, id));

    [HttpPost("turnos/{id:guid}/reprogramar")]
    public Task<IActionResult> Reprogramar(Guid id, [FromBody] ReprogramarTurnoIntegracionDto dto) =>
        Ejecutar(() => _turnos.ReprogramarAsync(SucursalId, id, dto));
```

Sumar `using TurneroApp.Application.Exceptions;` y `using TurneroApp.Application.Services;`.

- [ ] **Step 8: Correr y ver que pasan**

Run: `dotnet test tests/TurneroApp.IntegrationTests --filter "FullyQualifiedName~IntegracionTurnosHttpTests" -nodeReuse:false -p:UseSharedCompilation=false`
Expected: PASS (13 pruebas)

- [ ] **Step 9: Todas las pruebas**

Run: `dotnet test TurneroApp.sln -nodeReuse:false -p:UseSharedCompilation=false`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add src/Application/Exceptions/IntegracionTurnosException.cs src/Application/DTOs/Integracion/IntegracionTurnosDtos.cs src/Application/Services/IntegracionTurnosService.cs src/Api/Controllers/IntegracionController.cs src/Api/Program.cs tests/TurneroApp.IntegrationTests/Security/IntegracionTurnosHttpTests.cs
git commit -m "feat(integracion): negocio, servicios, horarios y turnos para PentaBot"
```

---

### Task 5: El panel del turnero conoce el origen "Chat"

**Files:**
- Modify: `C:\JUAN RUIZ\Trabajos\integracion-turnero\turnero-ui\src\types\index.ts`

- [ ] **Step 1:**

```ts
export type OrigenTurno = 'Web' | 'Administrativo' | 'Profesional' | 'Caja' | 'Manual' | 'Chat';
```

- [ ] **Step 2: Compilar**

Run (en `turnero-ui`): `npm run build`
Expected: compilación correcta.

- [ ] **Step 3: Commit** (en `turnero-ui`)

```bash
git add src/types/index.ts
git commit -m "feat(integracion): origen de turno Chat"
```

---

## Resultado (19/12)

- Las 5 tareas están hechas. Pasan las 214 pruebas unitarias (+6) y las 71 de integración (+13).
- Ramas `integracion-pentabot` de TurneroBack y TurneroFront, subidas.
