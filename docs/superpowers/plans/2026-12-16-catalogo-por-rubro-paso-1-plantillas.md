# Catálogo por rubro — Paso 1: plantillas, base y autos al formato nuevo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que la ficha de cada producto se describa con una plantilla por rubro (autos, inmuebles, general) guardada como datos en el servidor, y que los autos existentes pasen solos a ese formato sin que nada deje de funcionar.

**Architecture:** Las plantillas son archivos JSON incrustados en `ChatOmnicanal.Application` y se leen con `CatalogTemplates`. La ficha de un producto es un `CatalogSheet` (`valores` + `precio` + `estado`) que se guarda en `catalog_items.Attributes`, con la plantilla en `catalog_items.TemplateKey`. El negocio guarda su plantilla en `tenants.CatalogTemplate`. Un cambio de base reacomoda los autos viejos. Para no romper nada antes de los pasos siguientes: el servidor sigue aceptando la ficha de autos vieja al guardar, y el buscador del 16/12 sigue funcionando con un adaptador (`CatalogSheet.ToLegacyAuto`) hasta que el paso 2 lo generalice.

**Tech Stack:** .NET 8, EF Core 8 con Npgsql (jsonb), xUnit, React + TypeScript + Vitest en el panel.

**Spec:** `docs/superpowers/specs/2026-12-16-catalogo-por-rubro-y-fotos-design.md` (secciones 1 y 2, sin fotos).

**Repos:** la API está en `apps/api` (repo propio, rama `instagram-audio-fotos`); el panel en `apps/web` (repo propio, rama `volver-al-bot`). Los comandos de .NET usan `--artifacts-path` en una carpeta temporal porque la API local deja tomados los archivos de `bin`.

**Fuera de este paso:** buscador genérico (paso 2), fotos (paso 3 y 4), pantallas nuevas (paso 5). En `apps/api` hay archivos de fotos empezados y sin guardar (`Storage/`, `CatalogItemImage.cs`, paquetes en el `.csproj`): no se tocan ni se incluyen en los commits de este paso.

---

## Archivos

**API — nuevos**
- `src/ChatOmnicanal.Application/Catalog/Templates/CatalogTemplate.cs` — tipos de la plantilla.
- `src/ChatOmnicanal.Application/Catalog/Templates/CatalogTemplates.cs` — lectura de los JSON, búsqueda por clave y por rubro.
- `src/ChatOmnicanal.Application/Catalog/Templates/autos.json`, `inmuebles.json`, `general.json` — las plantillas.
- `src/ChatOmnicanal.Application/Catalog/CatalogSheet.cs` — la ficha genérica: lectura, escritura, conversión de la ficha vieja de autos, nombre y texto para el bot.
- `src/ChatOmnicanal.Infrastructure/Persistence/Migrations/<fecha>_CatalogTemplates.cs` — columnas nuevas y paso de los autos.
- `tests/ChatOmnicanal.Domain.Tests/Catalog/CatalogTemplatesTests.cs`, `CatalogSheetTests.cs`.
- `tests/ChatOmnicanal.Integration.Tests/API/CatalogTemplateApiTests.cs`.

**API — se modifican**
- `ChatOmnicanal.Application.csproj` (incrustar los JSON).
- `Domain/Entities/Tenant.cs`, `Domain/Entities/CatalogItem.cs` (columnas).
- `Infrastructure/Config/CatalogService.cs` (guardar con la plantilla).
- `Application/Knowledge/ConfigChunkProjector.cs` (texto con la plantilla).
- `Infrastructure/Config/CatalogSearchService.cs` (adaptador para el buscador).
- `Infrastructure/BotEngine/Services/TenantProfileService.cs` (el rubro define la plantilla).
- `API/Controllers/CatalogController.cs` (`GET /api/catalog/template`).
- `Evals/Dataset/CatalogText.cs` (dataset en formato nuevo).
- Tests existentes que leen la forma vieja: `CatalogAttributesApiTests.cs`, `CatalogTextTests.cs`.

**Panel — se modifican**
- `src/lib/catalogTemplates.ts` (leer y escribir la forma nueva) y su test.

---

### Task 1: Tipos de plantilla y las tres plantillas

**Files:**
- Create: `apps/api/src/ChatOmnicanal.Application/Catalog/Templates/CatalogTemplate.cs`
- Create: `apps/api/src/ChatOmnicanal.Application/Catalog/Templates/CatalogTemplates.cs`
- Create: `apps/api/src/ChatOmnicanal.Application/Catalog/Templates/{autos,inmuebles,general}.json`
- Modify: `apps/api/src/ChatOmnicanal.Application/ChatOmnicanal.Application.csproj`
- Test: `apps/api/tests/ChatOmnicanal.Domain.Tests/Catalog/CatalogTemplatesTests.cs`

- [ ] **Step 1: Escribir los tests**

```csharp
using ChatOmnicanal.Application.Catalog.Templates;
using Xunit;

namespace ChatOmnicanal.Domain.Tests.Catalog;

public class CatalogTemplatesTests
{
    [Theory]
    [InlineData("autos")]
    [InlineData("inmuebles")]
    [InlineData("general")]
    public void Every_template_loads_and_is_consistent(string key)
    {
        var t = CatalogTemplates.Get(key);

        Assert.Equal(key, t.Key);
        Assert.False(string.IsNullOrWhiteSpace(t.Nombre));
        Assert.Equal(t.Campos.Count, t.Campos.Select(c => c.Key).Distinct().Count());
        // El nombre del producto solo usa casilleros que existen
        foreach (var k in CatalogTemplate.PatternKeys(t.NombrePatron))
            Assert.Contains(t.Campos, c => c.Key == k);
        // Los de lista tienen opciones
        Assert.All(t.Campos.Where(c => c.Tipo is CatalogFieldType.Opcion or CatalogFieldType.Opciones),
            c => Assert.NotEmpty(c.Opciones!));
    }

    [Fact]
    public void Real_estate_has_the_agreed_fields()
    {
        var t = CatalogTemplates.Get("inmuebles");
        Assert.Equal(
            new[] { "operacion", "tipo", "barrio", "direccion", "ambientes", "dormitorios", "banos", "m2Cubiertos",
                    "m2Totales", "antiguedad", "cochera", "aptoCredito", "mascotas", "expensas", "comodidades" },
            t.Campos.Select(c => c.Key));
        Assert.Equal("vendido o alquilado", t.EstadoEtiqueta("vendido"));
        Assert.True(t.Campo("barrio")!.Nombra);
    }

    [Theory]
    [InlineData("Concesionaria de autos", "autos")]
    [InlineData("Agencia de usados y 0km", "autos")]
    [InlineData("Inmobiliaria", "inmuebles")]
    [InlineData("Venta y alquiler de propiedades", "inmuebles")]
    [InlineData("Pastelería", "general")]
    [InlineData(null, "general")]
    public void Rubro_picks_the_template(string? rubro, string expected) =>
        Assert.Equal(expected, CatalogTemplates.KeyForRubro(rubro));

    [Fact]
    public void Unknown_key_falls_back_to_general() =>
        Assert.Equal("general", CatalogTemplates.Get("no-existe").Key);
}
```

- [ ] **Step 2: Correr y ver que falla**

Run: `dotnet test tests/ChatOmnicanal.Domain.Tests --filter CatalogTemplatesTests --artifacts-path <tmp>/artifacts`
Expected: no compila (`CatalogTemplates` no existe).

- [ ] **Step 3: Tipos**

`CatalogTemplate.cs`:

```csharp
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace ChatOmnicanal.Application.Catalog.Templates;

[JsonConverter(typeof(JsonStringEnumConverter<CatalogFieldType>))]
public enum CatalogFieldType { Texto, Numero, Opcion, Opciones, SiNo }

/// <summary>Opción de una lista: el valor que se guarda y cómo se muestra.</summary>
public sealed record CatalogOption(string Valor, string Etiqueta);

/// <summary>Un casillero de la ficha.</summary>
public sealed record CatalogField(
    string Key,
    string Etiqueta,
    CatalogFieldType Tipo,
    string? Grupo = null,
    string? Unidad = null,
    IReadOnlyList<CatalogOption>? Opciones = null,
    bool Filtra = false,
    bool Nombra = false,
    IReadOnlyList<string>? Sinonimos = null,
    string? Ayuda = null);

/// <summary>Palabra del rubro que equivale a un valor ("0 km" → condicion = 0km; "4x4" → traccion = 4x4 o AWD).</summary>
public sealed record CatalogPhrase(string Frase, string Campo, IReadOnlyList<string> Valores);

/// <summary>
/// Plantilla de ficha de un rubro. Dice qué casilleros tiene un producto, cómo se arma su nombre
/// y cómo se llaman sus estados. Es la misma para el panel, el texto del bot y el buscador.
/// </summary>
public sealed record CatalogTemplate(
    string Key,
    string Nombre,
    string NombrePatron,
    IReadOnlyList<CatalogField> Campos,
    IReadOnlyDictionary<string, string>? Estados = null,
    IReadOnlyList<CatalogPhrase>? Frases = null,
    string? NotaPrecio = null)
{
    public static readonly IReadOnlyDictionary<string, string> EstadosBase = new Dictionary<string, string>
    {
        ["disponible"] = "disponible",
        ["reservado"] = "reservado",
        ["vendido"] = "vendido",
    };

    public CatalogField? Campo(string key) => Campos.FirstOrDefault(c => c.Key == key);

    public string EstadoEtiqueta(string estado) =>
        (Estados ?? EstadosBase).TryGetValue(estado, out var label) ? label
        : EstadosBase.TryGetValue(estado, out var b) ? b : estado;

    /// <summary>Claves que usa el patrón del nombre: "{marca} {modelo}" → marca, modelo.</summary>
    public static IEnumerable<string> PatternKeys(string pattern) =>
        Regex.Matches(pattern, @"\{(\w+)\}").Select(m => m.Groups[1].Value);
}
```

- [ ] **Step 4: Lector de plantillas**

`CatalogTemplates.cs`:

```csharp
using System.Collections.Concurrent;
using System.Globalization;
using System.Reflection;
using System.Text;
using System.Text.Json;

namespace ChatOmnicanal.Application.Catalog.Templates;

/// <summary>
/// Las plantillas vienen incrustadas en el ensamblado (Catalog/Templates/*.json). Una plantilla propia de
/// un negocio es otro archivo con su clave ("inmuebles-perez"); se asigna desde el superadmin.
/// </summary>
public static class CatalogTemplates
{
    public const string General = "general";
    public const string Autos = "autos";
    public const string Inmuebles = "inmuebles";

    private static readonly JsonSerializerOptions Json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Skip,
    };

    private static readonly Lazy<IReadOnlyDictionary<string, CatalogTemplate>> All = new(Load);

    public static IReadOnlyCollection<CatalogTemplate> List() => All.Value.Values.ToList();

    public static bool Exists(string? key) => key is not null && All.Value.ContainsKey(key);

    /// <summary>La plantilla con esa clave; si no existe, la general.</summary>
    public static CatalogTemplate Get(string? key) =>
        key is not null && All.Value.TryGetValue(key, out var t) ? t : All.Value[General];

    /// <summary>Las nuestras por rubro; una propia es cualquier otra clave.</summary>
    public static bool IsBuiltIn(string? key) => key is General or Autos or Inmuebles;

    private static readonly string[] AutosWords = ["auto", "concesionaria", "agencia", "automotor", "vehiculo", "usados", "0km", "0 km"];
    private static readonly string[] InmueblesWords = ["inmobiliari", "propiedad", "bienes raices", "real estate", "alquiler de departamento", "alquileres"];

    public static string KeyForRubro(string? rubro)
    {
        if (string.IsNullOrWhiteSpace(rubro)) return General;
        var r = Fold(rubro);
        if (InmueblesWords.Any(r.Contains)) return Inmuebles;
        if (AutosWords.Any(r.Contains)) return Autos;
        return General;
    }

    private static string Fold(string text)
    {
        var d = text.ToLowerInvariant().Normalize(NormalizationForm.FormD);
        return new string(d.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray());
    }

    private static IReadOnlyDictionary<string, CatalogTemplate> Load()
    {
        var asm = typeof(CatalogTemplates).Assembly;
        var result = new Dictionary<string, CatalogTemplate>();
        foreach (var name in asm.GetManifestResourceNames().Where(n => n.Contains(".Catalog.Templates.") && n.EndsWith(".json")))
        {
            using var stream = asm.GetManifestResourceStream(name)!;
            var t = JsonSerializer.Deserialize<CatalogTemplate>(stream, Json)
                ?? throw new InvalidOperationException($"Plantilla vacía: {name}");
            result.Add(t.Key, t);
        }
        if (!result.ContainsKey(General)) throw new InvalidOperationException("Falta la plantilla general.");
        return result;
    }
}
```

- [ ] **Step 5: Incrustar los JSON**

En `ChatOmnicanal.Application.csproj`, dentro de un `<ItemGroup>`:

```xml
<EmbeddedResource Include="Catalog\Templates\*.json" />
```

- [ ] **Step 6: Las plantillas**

`general.json`:

```json
{ "key": "general", "nombre": "General", "nombrePatron": "", "campos": [] }
```

`autos.json` (los casilleros de la ficha de hoy; `condicion` guarda `usado` o `0km` como ahora):

```json
{
  "key": "autos",
  "nombre": "Autos",
  "nombrePatron": "{marca} {modelo} {version} {anio}",
  "campos": [
    { "key": "marca", "etiqueta": "Marca", "tipo": "Texto", "grupo": "Datos principales", "filtra": true, "nombra": true },
    { "key": "modelo", "etiqueta": "Modelo", "tipo": "Texto", "grupo": "Datos principales", "filtra": true, "nombra": true },
    { "key": "version", "etiqueta": "Versión", "tipo": "Texto", "grupo": "Datos principales" },
    { "key": "condicion", "etiqueta": "Condición", "tipo": "Opcion", "grupo": "Datos principales", "filtra": true,
      "opciones": [ { "valor": "usado", "etiqueta": "Usado" }, { "valor": "0km", "etiqueta": "0 km (nuevo)" } ] },
    { "key": "anio", "etiqueta": "Año", "tipo": "Numero", "grupo": "Datos principales", "filtra": true, "sinonimos": ["año", "modelo"] },
    { "key": "kilometraje", "etiqueta": "Kilometraje", "tipo": "Numero", "unidad": "km", "grupo": "Datos principales", "filtra": true, "sinonimos": ["km", "kilómetros"] },
    { "key": "color", "etiqueta": "Color", "tipo": "Texto", "grupo": "Datos principales", "filtra": true },
    { "key": "transmision", "etiqueta": "Transmisión", "tipo": "Opcion", "grupo": "Características", "filtra": true,
      "opciones": [ { "valor": "Manual", "etiqueta": "Manual" }, { "valor": "Automática", "etiqueta": "Automática" } ],
      "sinonimos": ["caja", "automático", "automática", "manual", "mecánico"] },
    { "key": "motor", "etiqueta": "Motor", "tipo": "Texto", "grupo": "Características", "ayuda": "Ej.: 2.8 turbodiésel" },
    { "key": "combustible", "etiqueta": "Combustible", "tipo": "Opcion", "grupo": "Características", "filtra": true,
      "opciones": [ { "valor": "Nafta", "etiqueta": "Nafta" }, { "valor": "Diésel", "etiqueta": "Diésel" }, { "valor": "Híbrido", "etiqueta": "Híbrido" },
                    { "valor": "GNC", "etiqueta": "GNC" }, { "valor": "Eléctrico", "etiqueta": "Eléctrico" } ],
      "sinonimos": ["gasoil", "diesel", "naftero"] },
    { "key": "traccion", "etiqueta": "Tracción", "tipo": "Opcion", "grupo": "Características", "filtra": true,
      "opciones": [ { "valor": "Delantera", "etiqueta": "Delantera" }, { "valor": "Trasera", "etiqueta": "Trasera" }, { "valor": "4x2", "etiqueta": "4x2" },
                    { "valor": "4x4", "etiqueta": "4x4" }, { "valor": "AWD", "etiqueta": "AWD" } ] },
    { "key": "segmento", "etiqueta": "Segmento", "tipo": "Opcion", "grupo": "Características", "filtra": true,
      "opciones": [ { "valor": "Hatchback", "etiqueta": "Hatchback" }, { "valor": "Sedán", "etiqueta": "Sedán" }, { "valor": "SUV", "etiqueta": "SUV" },
                    { "valor": "Pickup", "etiqueta": "Pickup" }, { "valor": "Utilitario", "etiqueta": "Utilitario" }, { "valor": "Monovolumen", "etiqueta": "Monovolumen" } ],
      "sinonimos": ["hatch", "camioneta", "chata", "pick up", "furgón", "crossover"] },
    { "key": "consumo", "etiqueta": "Consumo", "tipo": "Texto", "grupo": "Características", "ayuda": "Ej.: 12 km/l" },
    { "key": "puertas", "etiqueta": "Puertas", "tipo": "Numero", "grupo": "Características" },
    { "key": "pasajeros", "etiqueta": "Pasajeros", "tipo": "Numero", "grupo": "Características", "filtra": true, "sinonimos": ["asientos", "plazas", "lugares"] },
    { "key": "confort", "etiqueta": "Confort", "tipo": "Opciones", "grupo": "Equipamiento",
      "opciones": [ { "valor": "Aire acondicionado", "etiqueta": "Aire acondicionado" }, { "valor": "Climatizador automático", "etiqueta": "Climatizador automático" },
                    { "valor": "Tapizado de cuero", "etiqueta": "Tapizado de cuero" }, { "valor": "Levantavidrios eléctricos", "etiqueta": "Levantavidrios eléctricos" },
                    { "valor": "Llantas de aleación", "etiqueta": "Llantas de aleación" }, { "valor": "Techo solar", "etiqueta": "Techo solar" } ] },
    { "key": "tecnologia", "etiqueta": "Tecnología", "tipo": "Opciones", "grupo": "Equipamiento",
      "opciones": [ { "valor": "Pantalla táctil", "etiqueta": "Pantalla táctil" }, { "valor": "Android Auto / Apple CarPlay", "etiqueta": "Android Auto / Apple CarPlay" },
                    { "valor": "Bluetooth", "etiqueta": "Bluetooth" }, { "valor": "Cámara de retroceso", "etiqueta": "Cámara de retroceso" },
                    { "valor": "Sensores de estacionamiento", "etiqueta": "Sensores de estacionamiento" }, { "valor": "Control de velocidad crucero", "etiqueta": "Control de velocidad crucero" } ] },
    { "key": "seguridad", "etiqueta": "Seguridad", "tipo": "Opciones", "grupo": "Equipamiento",
      "opciones": [ { "valor": "2 airbags", "etiqueta": "2 airbags" }, { "valor": "6 airbags", "etiqueta": "6 airbags" }, { "valor": "Frenos ABS", "etiqueta": "Frenos ABS" },
                    { "valor": "Control de estabilidad", "etiqueta": "Control de estabilidad" }, { "valor": "Control de tracción", "etiqueta": "Control de tracción" },
                    { "valor": "Frenado autónomo de emergencia", "etiqueta": "Frenado autónomo de emergencia" } ] }
  ],
  "frases": [
    { "frase": "0 km", "campo": "condicion", "valores": ["0km"] },
    { "frase": "4x4", "campo": "traccion", "valores": ["4x4", "AWD"] }
  ]
}
```

Las opciones de equipamiento son sugerencias: en `Opciones` se aceptan también valores que no están en la lista (el dataset tiene más).

`inmuebles.json`:

```json
{
  "key": "inmuebles",
  "nombre": "Inmuebles",
  "nombrePatron": "{tipo} {ambientes} amb. en {barrio}",
  "notaPrecio": "En alquiler, el precio es por mes.",
  "estados": { "disponible": "disponible", "reservado": "reservado", "vendido": "vendido o alquilado" },
  "campos": [
    { "key": "operacion", "etiqueta": "Operación", "tipo": "Opcion", "grupo": "Datos principales", "filtra": true,
      "opciones": [ { "valor": "venta", "etiqueta": "Venta" }, { "valor": "alquiler", "etiqueta": "Alquiler" }, { "valor": "temporario", "etiqueta": "Alquiler temporario" } ],
      "sinonimos": ["comprar", "venta", "alquilar", "alquiler", "temporario", "por día"] },
    { "key": "tipo", "etiqueta": "Tipo", "tipo": "Opcion", "grupo": "Datos principales", "filtra": true, "nombra": true,
      "opciones": [ { "valor": "Departamento", "etiqueta": "Departamento" }, { "valor": "Casa", "etiqueta": "Casa" }, { "valor": "PH", "etiqueta": "PH" },
                    { "valor": "Local", "etiqueta": "Local" }, { "valor": "Oficina", "etiqueta": "Oficina" }, { "valor": "Terreno", "etiqueta": "Terreno" },
                    { "valor": "Cochera", "etiqueta": "Cochera" } ],
      "sinonimos": ["depto", "dpto", "monoambiente", "lote"] },
    { "key": "barrio", "etiqueta": "Barrio", "tipo": "Texto", "grupo": "Datos principales", "filtra": true, "nombra": true, "sinonimos": ["zona"] },
    { "key": "direccion", "etiqueta": "Dirección", "tipo": "Texto", "grupo": "Datos principales" },
    { "key": "ambientes", "etiqueta": "Ambientes", "tipo": "Numero", "grupo": "Superficie y ambientes", "filtra": true, "sinonimos": ["amb", "ambiente"] },
    { "key": "dormitorios", "etiqueta": "Dormitorios", "tipo": "Numero", "grupo": "Superficie y ambientes", "filtra": true, "sinonimos": ["habitaciones", "cuartos", "dorm"] },
    { "key": "banos", "etiqueta": "Baños", "tipo": "Numero", "grupo": "Superficie y ambientes", "filtra": true, "sinonimos": ["baño"] },
    { "key": "m2Cubiertos", "etiqueta": "Superficie cubierta", "tipo": "Numero", "unidad": "m²", "grupo": "Superficie y ambientes", "filtra": true, "sinonimos": ["m2", "metros", "cubiertos"] },
    { "key": "m2Totales", "etiqueta": "Superficie total", "tipo": "Numero", "unidad": "m²", "grupo": "Superficie y ambientes", "filtra": true, "sinonimos": ["totales", "terreno"] },
    { "key": "antiguedad", "etiqueta": "Antigüedad", "tipo": "Numero", "unidad": "años", "grupo": "Superficie y ambientes", "filtra": true, "sinonimos": ["a estrenar", "años"] },
    { "key": "cochera", "etiqueta": "Cochera", "tipo": "SiNo", "grupo": "Condiciones", "filtra": true, "sinonimos": ["garage", "estacionamiento"] },
    { "key": "aptoCredito", "etiqueta": "Apto crédito", "tipo": "SiNo", "grupo": "Condiciones", "filtra": true, "sinonimos": ["crédito hipotecario", "apto banco"] },
    { "key": "mascotas", "etiqueta": "Acepta mascotas", "tipo": "SiNo", "grupo": "Condiciones", "filtra": true, "sinonimos": ["perro", "gato", "mascota"] },
    { "key": "expensas", "etiqueta": "Expensas", "tipo": "Numero", "unidad": "ARS", "grupo": "Condiciones", "filtra": true },
    { "key": "comodidades", "etiqueta": "Comodidades", "tipo": "Opciones", "grupo": "Comodidades", "filtra": true,
      "opciones": [ { "valor": "Pileta", "etiqueta": "Pileta" }, { "valor": "Parrilla", "etiqueta": "Parrilla" }, { "valor": "Balcón", "etiqueta": "Balcón" },
                    { "valor": "Terraza", "etiqueta": "Terraza" }, { "valor": "Seguridad", "etiqueta": "Seguridad" }, { "valor": "Gimnasio", "etiqueta": "Gimnasio" },
                    { "valor": "Laundry", "etiqueta": "Laundry" } ] }
  ]
}
```

- [ ] **Step 7: Correr los tests**

Run: `dotnet test tests/ChatOmnicanal.Domain.Tests --filter CatalogTemplatesTests --artifacts-path <tmp>/artifacts`
Expected: PASS (11 casos).

- [ ] **Step 8: Commit**

```bash
git add src/ChatOmnicanal.Application/Catalog/Templates src/ChatOmnicanal.Application/ChatOmnicanal.Application.csproj tests/ChatOmnicanal.Domain.Tests/Catalog/CatalogTemplatesTests.cs
git commit -m "feat(catalogo): plantillas de ficha por rubro (autos, inmuebles, general)"
```

---

### Task 2: La ficha genérica

**Files:**
- Create: `apps/api/src/ChatOmnicanal.Application/Catalog/CatalogSheet.cs`
- Test: `apps/api/tests/ChatOmnicanal.Domain.Tests/Catalog/CatalogSheetTests.cs`

- [ ] **Step 1: Escribir los tests**

```csharp
using System.Text.Json;
using ChatOmnicanal.Application.Catalog;
using ChatOmnicanal.Application.Catalog.Templates;
using Xunit;

namespace ChatOmnicanal.Domain.Tests.Catalog;

public class CatalogSheetTests
{
    private const string LegacyHilux = """
        {"marca":"Toyota","modelo":"Hilux","version":"2.8 SRV 4x4 AT","condicion":"usado","estado":"reservado",
         "anio":2019,"kilometraje":78000,"color":"Blanco",
         "precio":{"moneda":"USD","valor":31800,"anterior":null,"aConsultar":false},
         "caracteristicas":{"transmision":"Automática","traccion":"4x4","pasajeros":5},
         "equipamiento":{"confort":["Cabina doble"],"tecnologia":[],"seguridad":["3 airbags"]}}
        """;

    private const string Depto = """
        {"valores":{"operacion":"alquiler","tipo":"Departamento","barrio":"Nueva Córdoba","ambientes":2,"dormitorios":1,
                    "banos":1,"m2Cubiertos":48,"mascotas":true,"cochera":false,"expensas":85000,"comodidades":["Balcón","Laundry"]},
         "precio":{"moneda":"ARS","valor":520000,"anterior":null,"aConsultar":false},"estado":"disponible"}
        """;

    [Fact]
    public void Legacy_car_sheet_is_converted()
    {
        var sheet = CatalogSheet.Parse(LegacyHilux)!;

        Assert.Equal("Toyota", sheet.Text("marca"));
        Assert.Equal(78000m, sheet.Number("kilometraje"));
        Assert.Equal("Automática", sheet.Text("transmision"));
        Assert.Equal(new[] { "Cabina doble" }, sheet.List("confort"));
        Assert.Equal("reservado", sheet.Estado);
        Assert.Equal(31800m, sheet.Precio!.Valor);
        Assert.False(sheet.Valores.ContainsKey("tecnologia")); // lista vacía no se guarda
    }

    [Fact]
    public void New_shape_round_trips()
    {
        var sheet = CatalogSheet.Parse(Depto)!;
        var again = CatalogSheet.Parse(sheet.Serialize())!;

        Assert.Equal(2m, again.Number("ambientes"));
        Assert.True(again.Bool("mascotas"));
        Assert.Equal(new[] { "Balcón", "Laundry" }, again.List("comodidades"));
        Assert.Contains("\"valores\"", sheet.Serialize());
    }

    [Fact]
    public void Names_come_from_the_template()
    {
        Assert.Equal("Toyota Hilux 2.8 SRV 4x4 AT 2019",
            CatalogSheet.Parse(LegacyHilux)!.DisplayName(CatalogTemplates.Get("autos")));
        Assert.Equal("Departamento 2 amb. en Nueva Córdoba",
            CatalogSheet.Parse(Depto)!.DisplayName(CatalogTemplates.Get("inmuebles")));
    }

    [Fact]
    public void Real_estate_renders_for_the_bot()
    {
        var text = CatalogSheet.Parse(Depto)!.Render(CatalogTemplates.Get("inmuebles"));

        Assert.Contains("Operación: Alquiler.", text);
        Assert.Contains("Ambientes: 2.", text);
        Assert.Contains("Superficie cubierta: 48 m².", text);
        Assert.Contains("Acepta mascotas: sí.", text);
        Assert.Contains("Cochera: no.", text);
        Assert.Contains("Expensas: 85.000 ARS.", text);
        Assert.Contains("Comodidades: Balcón, Laundry.", text);
        Assert.Contains("Disponible.", text);
        Assert.Contains("En alquiler, el precio es por mes.", text);
    }

    [Fact]
    public void Car_renders_with_the_same_information_as_before()
    {
        var text = CatalogSheet.Parse(LegacyHilux)!.Render(CatalogTemplates.Get("autos"));

        Assert.Contains("Condición: Usado.", text);
        Assert.Contains("Kilometraje: 78.000 km.", text);
        Assert.Contains("Color: Blanco.", text);
        Assert.Contains("Estado: RESERVADO, no está disponible por ahora.", text);
        Assert.Contains("Transmisión: Automática.", text);
        Assert.Contains("Confort: Cabina doble.", text);
        Assert.DoesNotContain("Tecnología", text);
    }

    [Fact]
    public void Sold_uses_the_template_label()
    {
        var sold = CatalogSheet.Parse(Depto)! with { Estado = "vendido" };
        Assert.Contains("Estado: VENDIDO O ALQUILADO, ya no está disponible.", sold.Render(CatalogTemplates.Get("inmuebles")));
    }

    [Fact]
    public void Legacy_adapter_keeps_the_search_working()
    {
        var legacy = CatalogSheet.Parse(LegacyHilux)!.ToLegacyAuto();

        Assert.Equal("Hilux", legacy.Modelo);
        Assert.Equal(78000, legacy.Kilometraje);
        Assert.Equal("4x4", legacy.Caracteristicas!["traccion"].GetString());
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("no es json")]
    public void Invalid_json_means_no_sheet(string? json) => Assert.Null(CatalogSheet.Parse(json));
}
```

- [ ] **Step 2: Correr y ver que falla**

Run: `dotnet test tests/ChatOmnicanal.Domain.Tests --filter CatalogSheetTests --artifacts-path <tmp>/artifacts`
Expected: no compila (`CatalogSheet` no existe).

- [ ] **Step 3: Implementar**

`CatalogSheet.cs`:

```csharp
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ChatOmnicanal.Application.Catalog.Templates;

namespace ChatOmnicanal.Application.Catalog;

/// <summary>
/// Ficha de un producto, igual para todos los rubros: los valores de los casilleros de su plantilla,
/// el precio y el estado. Se guarda en CatalogItem.Attributes como { valores, precio, estado }.
/// Lee también la ficha vieja de autos (marca, modelo... en la raíz) y la pasa a esta forma.
/// </summary>
public sealed record CatalogSheet(IReadOnlyDictionary<string, JsonElement> Valores, CatalogPrice? Precio, string? Estado)
{
    private static readonly string[] LegacyRootKeys = ["marca", "modelo", "version", "condicion", "anio", "kilometraje", "color"];

    public static CatalogSheet? Parse(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try
        {
            using var doc = JsonDocument.Parse(json);
            return From(doc.RootElement);
        }
        catch (JsonException)
        {
            return null;
        }
    }

    public static CatalogSheet? From(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object) return null;
        var precio = root.TryGetProperty("precio", out var p) && p.ValueKind == JsonValueKind.Object
            ? p.Deserialize<CatalogPrice>(CatalogAttributes.Json) : null;
        var estado = root.TryGetProperty("estado", out var e) && e.ValueKind == JsonValueKind.String ? e.GetString() : null;

        var valores = new Dictionary<string, JsonElement>();
        if (root.TryGetProperty("valores", out var v) && v.ValueKind == JsonValueKind.Object)
        {
            foreach (var prop in v.EnumerateObject()) Add(valores, prop.Name, prop.Value);
        }
        else
        {
            // Ficha vieja de autos
            foreach (var key in LegacyRootKeys)
                if (root.TryGetProperty(key, out var val)) Add(valores, key, val);
            foreach (var group in new[] { "caracteristicas", "equipamiento" })
                if (root.TryGetProperty(group, out var g) && g.ValueKind == JsonValueKind.Object)
                    foreach (var prop in g.EnumerateObject()) Add(valores, prop.Name, prop.Value);
        }
        return new CatalogSheet(valores, precio, estado);
    }

    /// <summary>Se descartan los vacíos: null, texto en blanco y listas sin elementos.</summary>
    private static void Add(Dictionary<string, JsonElement> valores, string key, JsonElement value)
    {
        var empty = value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined
            || (value.ValueKind == JsonValueKind.String && string.IsNullOrWhiteSpace(value.GetString()))
            || (value.ValueKind == JsonValueKind.Array && value.GetArrayLength() == 0);
        if (!empty) valores[key] = value.Clone();
    }

    public string Serialize()
    {
        var obj = new JsonObject
        {
            ["valores"] = new JsonObject(Valores.Select(kv => KeyValuePair.Create(kv.Key, JsonNode.Parse(kv.Value.GetRawText())))),
            ["precio"] = Precio is null ? null : JsonSerializer.SerializeToNode(Precio, CatalogAttributes.Json),
            ["estado"] = Estado,
        };
        return obj.ToJsonString();
    }

    public string? Text(string key) => Valores.TryGetValue(key, out var v)
        ? v.ValueKind switch
        {
            JsonValueKind.String => v.GetString(),
            JsonValueKind.Number => v.GetRawText(),
            JsonValueKind.True => "sí",
            JsonValueKind.False => "no",
            _ => null,
        }
        : null;

    public decimal? Number(string key) =>
        Valores.TryGetValue(key, out var v)
            ? v.ValueKind == JsonValueKind.Number ? v.GetDecimal()
            : v.ValueKind == JsonValueKind.String && decimal.TryParse(v.GetString(), NumberStyles.Number, CultureInfo.InvariantCulture, out var d) ? d
            : null
            : null;

    public bool? Bool(string key) =>
        Valores.TryGetValue(key, out var v) && v.ValueKind is JsonValueKind.True or JsonValueKind.False ? v.GetBoolean() : null;

    public IReadOnlyList<string> List(string key) =>
        Valores.TryGetValue(key, out var v) && v.ValueKind == JsonValueKind.Array
            ? v.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => x.GetString()!).ToList()
            : [];

    /// <summary>Nombre del producto con el patrón de la plantilla, sin espacios de más.</summary>
    public string DisplayName(CatalogTemplate t)
    {
        if (string.IsNullOrWhiteSpace(t.NombrePatron)) return "";
        var name = System.Text.RegularExpressions.Regex.Replace(t.NombrePatron, @"\{(\w+)\}",
            m => t.Campo(m.Groups[1].Value) is { } f ? Display(f, m.Groups[1].Value) ?? "" : "");
        name = System.Text.RegularExpressions.Regex.Replace(name, @"\s+", " ").Trim();
        // "Departamento  amb. en" cuando falta un número: se limpia el conector suelto
        return System.Text.RegularExpressions.Regex.Replace(name, @"(^| )amb\. en", "$1en").Replace(" en $", "").Trim();
    }

    /// <summary>La ficha en texto para el bot (sin el nombre ni las notas libres, que van aparte).</summary>
    public string Render(CatalogTemplate t)
    {
        var sb = new StringBuilder();
        foreach (var f in t.Campos)
        {
            var value = Display(f, f.Key);
            if (value is null) continue;
            sb.Append($"{f.Etiqueta}: {value}. ");
        }

        if (Estado is { } estado)
        {
            var label = t.EstadoEtiqueta(estado);
            sb.Append(estado switch
            {
                "reservado" => $"Estado: {label.ToUpperInvariant()}, no está disponible por ahora. ",
                "vendido" => $"Estado: {label.ToUpperInvariant()}, ya no está disponible. ",
                "disponible" => "Disponible. ",
                _ => "",
            });
        }
        if (!string.IsNullOrWhiteSpace(t.NotaPrecio)) sb.Append(t.NotaPrecio).Append(' ');
        return sb.ToString().Trim();
    }

    private string? Display(CatalogField f, string key)
    {
        if (!Valores.ContainsKey(key)) return null;
        switch (f.Tipo)
        {
            case CatalogFieldType.SiNo:
                return Bool(key) is { } b ? (b ? "sí" : "no") : null;
            case CatalogFieldType.Opciones:
                var items = List(key).Select(x => Label(f, x)).ToList();
                return items.Count == 0 ? null : string.Join(", ", items);
            case CatalogFieldType.Opcion:
                return Text(key) is { } o ? Label(f, o) : null;
            case CatalogFieldType.Numero:
                if (Number(key) is not { } n) return null;
                // El año no lleva separador de miles
                var shown = key == "anio" ? n.ToString(CultureInfo.InvariantCulture) : CatalogAttributes.Number(n);
                return f.Unidad is null ? shown : $"{shown} {f.Unidad}";
            default:
                return Text(key);
        }
    }

    private static string Label(CatalogField f, string value) =>
        f.Opciones?.FirstOrDefault(o => o.Valor == value)?.Etiqueta ?? value;

    /// <summary>Ficha vieja de autos, para el buscador del 16/12 hasta que el paso 2 lo generalice.</summary>
    public CatalogAttributesData ToLegacyAuto()
    {
        var caracteristicas = new Dictionary<string, JsonElement>();
        foreach (var key in new[] { "transmision", "motor", "combustible", "traccion", "segmento", "consumo", "puertas", "pasajeros" })
            if (Valores.TryGetValue(key, out var v)) caracteristicas[key] = v;
        var equipamiento = new Dictionary<string, List<string>>();
        foreach (var key in new[] { "confort", "tecnologia", "seguridad" })
            equipamiento[key] = List(key).ToList();

        return new CatalogAttributesData(
            Text("marca"), Text("modelo"), Text("version"), Text("condicion"), Estado,
            Number("anio") is { } anio ? (int)anio : null,
            Number("kilometraje") is { } km ? (int)km : null,
            Text("color"), Precio, caracteristicas, equipamiento);
    }
}
```

- [ ] **Step 4: Correr los tests**

Run: `dotnet test tests/ChatOmnicanal.Domain.Tests --filter "CatalogSheetTests|CatalogTemplatesTests" --artifacts-path <tmp>/artifacts`
Expected: PASS. Si `DisplayName` de inmuebles deja espacios o conectores sueltos, corregir la limpieza con un caso de test (inmueble sin ambientes → "Local en Centro").

- [ ] **Step 5: Commit**

```bash
git add src/ChatOmnicanal.Application/Catalog/CatalogSheet.cs tests/ChatOmnicanal.Domain.Tests/Catalog/CatalogSheetTests.cs
git commit -m "feat(catalogo): ficha genérica con nombre y texto armados por la plantilla"
```

---

### Task 3: Columnas nuevas y paso de los autos al formato nuevo

**Files:**
- Modify: `apps/api/src/ChatOmnicanal.Domain/Entities/Tenant.cs`
- Modify: `apps/api/src/ChatOmnicanal.Domain/Entities/CatalogItem.cs`
- Create: `apps/api/src/ChatOmnicanal.Infrastructure/Persistence/Migrations/<fecha>_CatalogTemplates.cs` (generada)

- [ ] **Step 1: Columnas en las entidades**

`Tenant.cs`, después de `InternalNotes`:

```csharp
    /// <summary>Plantilla de ficha del catálogo (autos, inmuebles, general o una propia). La define el rubro del alta.</summary>
    public string CatalogTemplate { get; set; } = "general";
```

`CatalogItem.cs`, después de `Attributes`:

```csharp
    // Plantilla con la que se cargó la ficha: si el negocio cambia de plantilla, sus productos se siguen leyendo bien
    public string? TemplateKey { get; set; }
```

- [ ] **Step 2: Generar la migración**

Run: `dotnet ef migrations add CatalogTemplates -p src/ChatOmnicanal.Infrastructure -s src/ChatOmnicanal.Infrastructure -o Persistence/Migrations`
Expected: crea la migración con `AddColumn` de `CatalogTemplate` (default `""`) y `TemplateKey`.

- [ ] **Step 3: Agregar el paso de los datos**

En `Up`, cambiar el `defaultValue` de `CatalogTemplate` a `"general"` y, al final, agregar:

```csharp
            // Los autos guardados con la ficha vieja (marca, modelo... en la raíz) pasan a { valores, precio, estado }
            migrationBuilder.Sql("""
                UPDATE catalog_items SET
                  "TemplateKey" = 'autos',
                  "Attributes" = jsonb_build_object(
                    'valores', jsonb_strip_nulls(
                        jsonb_build_object(
                          'marca', "Attributes"->'marca', 'modelo', "Attributes"->'modelo', 'version', "Attributes"->'version',
                          'condicion', "Attributes"->'condicion', 'anio', "Attributes"->'anio',
                          'kilometraje', "Attributes"->'kilometraje', 'color', "Attributes"->'color')
                        || COALESCE("Attributes"->'caracteristicas', '{}'::jsonb)
                        || COALESCE("Attributes"->'equipamiento', '{}'::jsonb)),
                    'precio', "Attributes"->'precio',
                    'estado', "Attributes"->'estado')
                WHERE "Attributes" IS NOT NULL AND NOT ("Attributes" ? 'valores');
                """);

            // Los negocios con autos cargados o con rubro de autos usan la plantilla de autos
            migrationBuilder.Sql("""
                UPDATE tenants t SET "CatalogTemplate" = 'autos'
                WHERE EXISTS (SELECT 1 FROM catalog_items c WHERE c."TenantId" = t."Id" AND c."TemplateKey" = 'autos')
                   OR EXISTS (SELECT 1 FROM tenant_profiles p WHERE p."TenantId" = t."Id"
                              AND p."Rubro" ~* '(auto|concesionaria|agencia|automotor|veh[ií]culo|usados|0 ?km)');
                UPDATE tenants t SET "CatalogTemplate" = 'inmuebles'
                WHERE t."CatalogTemplate" = 'general' AND EXISTS (SELECT 1 FROM tenant_profiles p WHERE p."TenantId" = t."Id"
                              AND p."Rubro" ~* '(inmobiliari|propiedad|bienes ra[ií]ces)');
                """);
```

Las listas vacías de equipamiento quedan como `[]` dentro de `valores`; `CatalogSheet` las descarta al leer, y al volver a guardar ya no están.

- [ ] **Step 4: Probar la migración sobre la base local con datos reales**

Antes, guardar el texto actual de los productos de Córdoba Motors:

```bash
docker exec <postgres> psql -U postgres -d chatomnicanal -Atc "select count(*) from catalog_items where \"Attributes\" is not null and not (\"Attributes\" ? 'valores')"
```

Expected: 60 (Córdoba Motors) más los del negocio de evaluación.

Run: `dotnet ef database update -p src/ChatOmnicanal.Infrastructure -s src/ChatOmnicanal.Infrastructure`
Después:

```bash
docker exec <postgres> psql -U postgres -d chatomnicanal -Atc "select count(*) from catalog_items where \"Attributes\" ? 'valores'"
docker exec <postgres> psql -U postgres -d chatomnicanal -Atc "select t.\"Name\", t.\"CatalogTemplate\" from tenants t order by 1"
docker exec <postgres> psql -U postgres -d chatomnicanal -Atc "select \"Attributes\" from catalog_items where \"TemplateKey\"='autos' limit 1"
```

Expected: mismo número que antes; Córdoba Motors con `autos`; la ficha con `valores.marca`, `valores.transmision`, `valores.confort`, `precio` y `estado`.

- [ ] **Step 5: Commit**

```bash
git add src/ChatOmnicanal.Domain/Entities/Tenant.cs src/ChatOmnicanal.Domain/Entities/CatalogItem.cs src/ChatOmnicanal.Infrastructure/Persistence/Migrations
git commit -m "feat(catalogo): plantilla por negocio y por producto; los autos pasan al formato nuevo"
```

---

### Task 4: El servidor usa la ficha genérica

**Files:**
- Modify: `apps/api/src/ChatOmnicanal.Infrastructure/Config/CatalogService.cs`
- Modify: `apps/api/src/ChatOmnicanal.Application/Knowledge/ConfigChunkProjector.cs:60-70`
- Modify: `apps/api/src/ChatOmnicanal.Infrastructure/Config/CatalogSearchService.cs`
- Modify: `apps/api/src/ChatOmnicanal.Evals/Dataset/CatalogText.cs`
- Modify tests: `tests/ChatOmnicanal.Integration.Tests/API/CatalogAttributesApiTests.cs`, `tests/ChatOmnicanal.Domain.Tests/Evals/CatalogTextTests.cs`

- [ ] **Step 1: Ajustar los tests a la forma nueva**

En `CatalogAttributesApiTests`:
- `Creating_with_a_sheet_builds_name_and_price_on_the_server`: el negocio de prueba tiene que usar la plantilla `autos` (ver Step 2 de la Task 5; mientras tanto, crear el producto con la ficha vieja, que ya trae marca y modelo, y el servidor la reconoce como autos). Cambiar las lecturas:

```csharp
        Assert.Equal("Negro", created.Attributes!.Value.GetProperty("valores").GetProperty("color").GetString());
        var list = await client.GetFromJsonAsync<List<CatalogItemDto>>("/api/catalog");
        Assert.Equal(41000, list!.Single().Attributes!.Value.GetProperty("valores").GetProperty("kilometraje").GetInt32());
```

- `The_bot_memory_gets_the_sheet_as_text`:

```csharp
        Assert.StartsWith("Toyota Hilux 2.8 SRX 4x4 AT 2022. Marca: Toyota.", chunk.Content);
        Assert.Contains("Kilometraje: 41.000 km.", chunk.Content);
        Assert.Contains("Transmisión: Automática.", chunk.Content);
        Assert.Contains("Estado: RESERVADO", chunk.Content);
        Assert.Contains("Impecable. Precio: USD 44.500.", chunk.Content);
```

Agregar un caso de inmueble:

```csharp
    [Fact]
    public async Task A_real_estate_sheet_is_saved_and_named_with_its_template()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync();
        using (var scope = _fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            await db.Tenants.Where(t => t.Id == tenant.Id).ExecuteUpdateAsync(s => s.SetProperty(t => t.CatalogTemplate, "inmuebles"));
        }
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);
        var ficha = JsonSerializer.SerializeToElement(new
        {
            valores = new { operacion = "alquiler", tipo = "Departamento", barrio = "Nueva Córdoba", ambientes = 2, mascotas = true },
            precio = new { moneda = "ARS", valor = 520000, anterior = (decimal?)null, aConsultar = false },
            estado = "disponible",
        });

        var created = await (await client.PostAsJsonAsync("/api/catalog", new CatalogItemRequest("", null, null, 0, ficha)))
            .Content.ReadFromJsonAsync<CatalogItemDto>();

        Assert.Equal("Departamento 2 amb. en Nueva Córdoba", created!.Name);
        Assert.Equal("ARS 520.000", created.Price);
        using var scope2 = _fixture.Factory.Services.CreateScope();
        var db2 = scope2.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.Equal("inmuebles", (await db2.CatalogItems.SingleAsync(c => c.Id == created.Id)).TemplateKey);
    }
```

En `CatalogTextTests`, cambiar la lectura de la línea 48 por:

```csharp
        var item = CatalogText.ToCatalogItem(v, Guid.NewGuid());
        var text = CatalogSheet.Parse(item.Attributes)!.Render(CatalogTemplates.Get(item.TemplateKey));
```

y ajustar sus `Assert` al texto nuevo (`"Condición: Usado."`, `"Kilometraje: ..."`).

- [ ] **Step 2: Correr y ver que fallan**

Run: `dotnet test tests/ChatOmnicanal.Integration.Tests --filter CatalogAttributesApiTests --artifacts-path <tmp>/artifacts`
Expected: FAIL (el servidor guarda la forma vieja).

- [ ] **Step 3: `CatalogService` guarda con la plantilla**

Reemplazar `Apply` y su uso, para que reciba la plantilla del producto:

```csharp
    public async Task<CatalogItemDto> CreateAsync(Guid tenantId, CatalogItemRequest r, CancellationToken ct = default)
    {
        var template = await _db.Tenants.Where(t => t.Id == tenantId).Select(t => t.CatalogTemplate).FirstOrDefaultAsync(ct);
        var item = new CatalogItem { TenantId = tenantId };
        Apply(item, r, template);
        ...
    }

    public async Task<CatalogItemDto?> UpdateAsync(...)
    {
        ...
        var template = item.TemplateKey
            ?? await _db.Tenants.Where(t => t.Id == tenantId).Select(t => t.CatalogTemplate).FirstOrDefaultAsync(ct);
        Apply(item, r, template);
        ...
    }

    /// <summary>
    /// Copia el pedido al producto. Con ficha, el precio y (si falta) el nombre salen de la ficha y su plantilla.
    /// La ficha vieja de autos (marca, modelo... en la raíz) se acepta y se guarda en la forma nueva.
    /// </summary>
    private static void Apply(CatalogItem item, CatalogItemRequest r, string? tenantTemplate)
    {
        item.Name = r.Name;
        item.Description = r.Description;
        item.Price = r.Price;
        item.Order = r.Order;
        item.Attributes = null;
        item.TemplateKey = null;

        if (r.Attributes is { ValueKind: JsonValueKind.Object } json && CatalogSheet.From(json) is { } sheet)
        {
            var isLegacyCar = !json.TryGetProperty("valores", out _);
            var template = CatalogTemplates.Get(isLegacyCar ? CatalogTemplates.Autos : tenantTemplate);
            item.TemplateKey = template.Key;
            item.Attributes = sheet.Serialize();
            item.Price = CatalogAttributes.FormatPrice(sheet.Precio) ?? r.Price;
            if (string.IsNullOrWhiteSpace(item.Name)) item.Name = sheet.DisplayName(template);
        }
    }
```

Agregar `using ChatOmnicanal.Application.Catalog.Templates;`.

- [ ] **Step 4: El texto para el bot usa la plantilla**

En `ConfigChunkProjector.cs`, reemplazar el bloque de la ficha:

```csharp
            // Ficha estructurada: va en texto antes de las notas libres, armada con la plantilla del producto
            var ficha = Catalog.CatalogSheet.Parse(it.Attributes);
            if (ficha is not null)
            {
                var texto = ficha.Render(Catalog.Templates.CatalogTemplates.Get(it.TemplateKey));
                if (Has(texto)) sb.Append(' ').Append(texto);
            }
```

- [ ] **Step 5: El buscador sigue funcionando con el adaptador**

En `CatalogSearchService.SearchAsync`, reemplazar la lectura:

```csharp
        var raw = await _db.CatalogItems.AsNoTracking()
            .Where(c => c.TenantId == tenantId && c.Attributes != null && c.TemplateKey == CatalogTemplates.Autos)
            .Select(c => c.Attributes)
            .ToListAsync(ct);
        // Hasta el paso 2 el buscador entiende solo autos: se le pasa la ficha en su forma vieja
        var items = raw.Select(CatalogSheet.Parse).OfType<CatalogSheet>().Select(s => s.ToLegacyAuto()).ToList();
```

- [ ] **Step 6: El dataset de Córdoba Motors en formato nuevo**

`CatalogText.ToCatalogItem`:

```csharp
    public static CatalogItem ToCatalogItem(VehiculoDataset v, Guid tenantId)
    {
        var attributes = ToAttributes(v);
        // La ficha vieja se convierte con el mismo código que usa la API al recibirla
        var sheet = CatalogSheet.Parse(CatalogAttributes.Serialize(attributes))!;
        return new CatalogItem
        {
            TenantId = tenantId,
            Name = $"{v.Nombre} {v.Anio}",
            Description = v.Descripcion,
            Price = CatalogAttributes.FormatPrice(attributes.Precio),
            Attributes = sheet.Serialize(),
            TemplateKey = CatalogTemplates.Autos,
            Order = v.Orden,
        };
    }
```

Y en `DatasetLoader`, donde se arma el negocio, poner `tenant.CatalogTemplate = CatalogTemplates.KeyForRubro(n.Perfil.Rubro)`.

- [ ] **Step 7: Correr todos los tests**

Run: `dotnet test tests/ChatOmnicanal.Domain.Tests --artifacts-path <tmp>/artifacts` y `dotnet test tests/ChatOmnicanal.Integration.Tests --artifacts-path <tmp>/artifacts`
Expected: todo PASS. Los de `CatalogSearchTests` siguen igual porque el buscador recibe la forma vieja.

- [ ] **Step 8: Commit**

```bash
git add src/ChatOmnicanal.Infrastructure/Config src/ChatOmnicanal.Application/Knowledge/ConfigChunkProjector.cs src/ChatOmnicanal.Evals/Dataset tests
git commit -m "feat(catalogo): guardar y leer la ficha con su plantilla"
```

---

### Task 5: La plantilla del negocio

**Files:**
- Modify: `apps/api/src/ChatOmnicanal.Infrastructure/BotEngine/Services/TenantProfileService.cs`
- Modify: `apps/api/src/ChatOmnicanal.API/Controllers/CatalogController.cs`
- Test: `apps/api/tests/ChatOmnicanal.Integration.Tests/API/CatalogTemplateApiTests.cs`

- [ ] **Step 1: Escribir los tests**

```csharp
using System.Net.Http.Json;
using ChatOmnicanal.Application.Catalog.Templates;
using ChatOmnicanal.Application.TenantProfiles;
using ChatOmnicanal.Infrastructure.Persistence;
using ChatOmnicanal.Integration.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace ChatOmnicanal.Integration.Tests.API;

public class CatalogTemplateApiTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _fixture;
    public CatalogTemplateApiTests(DatabaseFixture fixture) => _fixture = fixture;

    private static UpsertTenantProfileRequest Profile(string rubro) => new(
        Address: null, Timezone: null, ContactPhone: null, ContactEmail: null, Tone: null,
        BusinessHoursJson: null, ShippingInfo: null, PaymentMethods: null, Rubro: rubro);

    [Fact]
    public async Task The_rubro_picks_the_template_and_the_panel_can_read_it()
    {
        var (user, _) = await _fixture.SeedUserWithTenantAsync();
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        Assert.Equal("general", (await client.GetFromJsonAsync<CatalogTemplate>("/api/catalog/template"))!.Key);

        (await client.PutAsJsonAsync("/api/tenant-profile", Profile("Inmobiliaria"))).EnsureSuccessStatusCode();
        var t = await client.GetFromJsonAsync<CatalogTemplate>("/api/catalog/template");

        Assert.Equal("inmuebles", t!.Key);
        Assert.Contains(t.Campos, c => c.Key == "ambientes" && c.Tipo == CatalogFieldType.Numero);
    }

    [Fact]
    public async Task A_custom_template_is_not_overwritten_by_the_rubro()
    {
        var (user, tenant) = await _fixture.SeedUserWithTenantAsync();
        using (var scope = _fixture.Factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            await db.Tenants.Where(t => t.Id == tenant.Id).ExecuteUpdateAsync(s => s.SetProperty(t => t.CatalogTemplate, "inmuebles-perez"));
        }
        var client = _fixture.CreateAuthenticatedClient(user.ClerkId);

        (await client.PutAsJsonAsync("/api/tenant-profile", Profile("Concesionaria"))).EnsureSuccessStatusCode();

        using var scope2 = _fixture.Factory.Services.CreateScope();
        var db2 = scope2.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        Assert.Equal("inmuebles-perez", (await db2.Tenants.SingleAsync(t => t.Id == tenant.Id)).CatalogTemplate);
    }
}
```

Antes de escribirlos, confirmar la ruta real del perfil (`grep -rn "Route(" src/ChatOmnicanal.API/Controllers/*Profile*`) y los nombres de `UpsertTenantProfileRequest`, y ajustar.

- [ ] **Step 2: Correr y ver que fallan**

Run: `dotnet test tests/ChatOmnicanal.Integration.Tests --filter CatalogTemplateApiTests --artifacts-path <tmp>/artifacts`
Expected: FAIL (404 en `/api/catalog/template`).

- [ ] **Step 3: El rubro define la plantilla**

En `TenantProfileService.UpsertProfileAsync`, antes de `SaveChangesAsync`:

```csharp
        // El rubro define la plantilla del catálogo, salvo que el negocio tenga una propia (la asigna el superadmin)
        var tenant = await _db.Tenants.FirstAsync(t => t.Id == tenantId, ct);
        if (CatalogTemplates.IsBuiltIn(tenant.CatalogTemplate))
            tenant.CatalogTemplate = CatalogTemplates.KeyForRubro(request.Rubro);
```

Agregar `using ChatOmnicanal.Application.Catalog.Templates;`.

- [ ] **Step 4: La API publica la plantilla del negocio**

En `CatalogController`, inyectar `IApplicationDbContext db` y agregar:

```csharp
    /// <summary>La plantilla de ficha del negocio: el panel arma el formulario con ella.</summary>
    [HttpGet("template")]
    public async Task<ActionResult<CatalogTemplate>> Template(CancellationToken ct)
    {
        if (!_currentTenant.IsAuthenticated) return Unauthorized();
        var key = await _db.Tenants.Where(t => t.Id == _currentTenant.TenantId).Select(t => t.CatalogTemplate).FirstOrDefaultAsync(ct);
        return Ok(CatalogTemplates.Get(key));
    }
```

- [ ] **Step 5: Correr los tests**

Run: `dotnet test tests/ChatOmnicanal.Integration.Tests --filter "CatalogTemplateApiTests|CatalogAttributesApiTests" --artifacts-path <tmp>/artifacts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/ChatOmnicanal.Infrastructure/BotEngine/Services/TenantProfileService.cs src/ChatOmnicanal.API/Controllers/CatalogController.cs tests/ChatOmnicanal.Integration.Tests/API/CatalogTemplateApiTests.cs
git commit -m "feat(catalogo): el rubro define la plantilla y la API la publica"
```

---

### Task 6: El panel lee y escribe la forma nueva

**Files:**
- Modify: `apps/web/src/lib/catalogTemplates.ts`
- Modify: `apps/web/src/components/settings/catalog/AutoCatalog.tsx:69`
- Test: `apps/web/src/lib/catalogTemplates.test.ts`

El formulario de autos se queda como está hasta el paso 5 (formulario armado desde la plantilla). Solo cambia cómo se traduce la ficha al leerla y al guardarla.

- [ ] **Step 1: Escribir los tests**

Agregar a `catalogTemplates.test.ts`:

```ts
import { fromAutoAttributes, toAutoAttributes } from "./catalogTemplates"

describe("ficha de autos en la forma nueva", () => {
  const nueva = {
    valores: { marca: "Toyota", modelo: "Hilux", version: "SRX", condicion: "usado", anio: 2022, kilometraje: 41000,
      color: "Negro", transmision: "Automática", traccion: "4x4", confort: ["Tapizado de cuero"] },
    precio: { moneda: "USD", valor: 44500, anterior: null, aConsultar: false },
    estado: "reservado",
  }

  it("la lee", () => {
    const a = toAutoAttributes(nueva)
    expect(a.marca).toBe("Toyota")
    expect(a.kilometraje).toBe(41000)
    expect(a.caracteristicas.transmision).toBe("Automática")
    expect(a.equipamiento.confort).toEqual(["Tapizado de cuero"])
    expect(a.estado).toBe("reservado")
  })

  it("la escribe y vuelve igual", () => {
    const sheet = fromAutoAttributes(toAutoAttributes(nueva))
    expect(sheet.valores.traccion).toBe("4x4")
    expect(sheet.precio.valor).toBe(44500)
    expect(toAutoAttributes(sheet)).toEqual(toAutoAttributes(nueva))
  })

  it("sigue leyendo la forma vieja", () => {
    expect(toAutoAttributes({ marca: "Ford", caracteristicas: { motor: "3.2" } }).caracteristicas.motor).toBe("3.2")
  })
})
```

- [ ] **Step 2: Correr y ver que falla**

Run: `npx vitest run src/lib/catalogTemplates.test.ts`
Expected: FAIL (`fromAutoAttributes` no existe).

- [ ] **Step 3: Implementar**

En `catalogTemplates.ts`, cambiar `toAutoAttributes` para aceptar las dos formas y agregar `fromAutoAttributes`:

```ts
const CARACTERISTICAS_KEYS = AUTO_CARACTERISTICAS.map((f) => f.key)
const EQUIPAMIENTO_KEYS = ["confort", "tecnologia", "seguridad"] as const

/** Ficha como la guarda el servidor desde el 16/12/2026: los casilleros en `valores`, el precio y el estado aparte. */
export interface CatalogSheetJson {
  valores: Record<string, unknown>
  precio: AutoPrice
  estado: Estado
}

/** Completa con valores por defecto lo que venga incompleto de la API. Lee la forma nueva y la vieja. */
export function toAutoAttributes(raw: unknown): AutoAttributes {
  const base = emptyAutoAttributes()
  if (!raw || typeof raw !== "object") return base
  const r = raw as Record<string, unknown>
  if (r.valores && typeof r.valores === "object") {
    const v = r.valores as Record<string, unknown>
    const caracteristicas: Record<string, string | number | null> = {}
    for (const key of CARACTERISTICAS_KEYS) if (v[key] != null) caracteristicas[key] = v[key] as string | number
    const lista = (key: string) => (Array.isArray(v[key]) ? (v[key] as string[]) : [])
    return {
      ...base,
      marca: (v.marca as string) ?? "",
      modelo: (v.modelo as string) ?? "",
      version: (v.version as string) ?? "",
      condicion: (v.condicion as Condicion) ?? base.condicion,
      anio: (v.anio as number) ?? null,
      kilometraje: (v.kilometraje as number) ?? null,
      color: (v.color as string) ?? "",
      estado: (r.estado as Estado) ?? base.estado,
      precio: { ...base.precio, ...((r.precio as Partial<AutoPrice>) ?? {}) },
      caracteristicas,
      equipamiento: { confort: lista("confort"), tecnologia: lista("tecnologia"), seguridad: lista("seguridad") },
    }
  }
  const old = raw as Partial<AutoAttributes>
  return {
    ...base,
    ...old,
    precio: { ...base.precio, ...(old.precio ?? {}) },
    caracteristicas: { ...(old.caracteristicas ?? {}) },
    equipamiento: {
      confort: old.equipamiento?.confort ?? [],
      tecnologia: old.equipamiento?.tecnologia ?? [],
      seguridad: old.equipamiento?.seguridad ?? [],
    },
  }
}

/** La ficha de autos en la forma que guarda el servidor. */
export function fromAutoAttributes(a: AutoAttributes): CatalogSheetJson {
  const valores: Record<string, unknown> = {
    marca: a.marca, modelo: a.modelo, version: a.version, condicion: a.condicion,
    anio: a.anio, kilometraje: a.kilometraje, color: a.color,
    ...a.caracteristicas,
  }
  for (const key of EQUIPAMIENTO_KEYS) valores[key] = a.equipamiento[key]
  return { valores, precio: a.precio, estado: a.estado }
}
```

En `AutoCatalog.tsx` línea 69, guardar con la forma nueva:

```tsx
      attributes: fromAutoAttributes(value.attributes) as unknown as Record<string, unknown>,
```

(y sumar `fromAutoAttributes` al import).

- [ ] **Step 4: Correr tipos y tests**

Run: `npx tsc -b --noEmit && npx vitest run`
Expected: sin errores; todos PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/catalogTemplates.ts src/lib/catalogTemplates.test.ts src/components/settings/catalog/AutoCatalog.tsx
git commit -m "feat(catalogo): el panel lee y guarda la ficha en la forma nueva"
```

---

### Task 7: Verificación con datos reales

- [ ] **Step 1: Reconstruir la memoria de Córdoba Motors**

Con la API levantada, guardar cualquier dato del perfil desde el panel, o llamar a `RebuildConfigChunksAsync` para el negocio. Revisar un pedazo de memoria:

```bash
docker exec <postgres> psql -U postgres -d chatomnicanal -Atc "select left(\"Content\",300) from knowledge_chunks k join tenants t on t.\"Id\"=k.\"TenantId\" where t.\"Name\"='Córdoba Motors' and \"Category\"='Productos' limit 2"
```

Expected: "Toyota Corolla 2.0 SEG CVT 2019. Marca: Toyota. Modelo: Corolla. ... Condición: Usado. Año: 2019. Kilometraje: 67.000 km. ... Disponible."

- [ ] **Step 2: Probar en el panel**

Abrir Catálogo en Córdoba Motors: las tarjetas muestran los autos como antes; editar uno, guardar y volver a abrirlo sin perder datos.

- [ ] **Step 3: Probar el bot en el simulador**

"¿qué SUV automática tienen por menos de 18 mil dólares?" tiene que seguir listando 2008, EcoSport y Renegade.

- [ ] **Step 4: Subir las ramas**

```bash
git -C apps/api push
git -C apps/web push
```

---

## Lo que sigue (planes aparte)

- **Paso 2:** buscador y texto del bot para cualquier plantilla, y nueva corrida de la evaluación.
- **Paso 3:** almacenamiento y fotos en el servidor.
- **Paso 4:** envío de fotos por el bot y opción "Cómo se presenta".
- **Paso 5:** maquetas y pantallas (formulario desde la plantilla, carga de fotos, selector en el superadmin).
- **Paso 6:** dataset de la inmobiliaria y su evaluación.
