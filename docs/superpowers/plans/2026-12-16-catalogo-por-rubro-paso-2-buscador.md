# Catálogo por rubro — Paso 2: buscador para cualquier plantilla

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el buscador por campos del 16/12 (precio, km, caja...) entienda cualquier plantilla, empezando por inmuebles, sin empeorar lo que ya resuelve en autos.

**Architecture:** El buscador deja de tener los casilleros de autos escritos en el código. Lee la plantilla del negocio: qué casilleros filtran, de qué tipo son, cómo los nombra la gente y qué valores tienen sus opciones. Los filtros pasan a ser genéricos (valores de una lista, rango numérico, sí/no, lista que contiene) y se comparan contra `CatalogSheet`. Lo que es propio de un rubro ("0 km", "4x4", "el más nuevo") se describe en la plantilla, no en el código.

**Tech Stack:** .NET 8, xUnit.

**Spec:** `docs/superpowers/specs/2026-12-16-catalogo-por-rubro-y-fotos-design.md`, sección 3 ("Buscador por campos").

---

## Cambios en las plantillas

Se agregan al formato (todos opcionales):

- En cada opción, `sinonimos`: palabras que la nombran ("automático", "automática" → Automática; "depto", "dpto" → Departamento; "alquilar" → alquiler).
- En cada casillero numérico, `comparar`: qué significa un número sin "hasta" ni "más de". `exacto` (de fábrica: "2 ambientes"), `maximo` ("60 mil km", "100 mil de expensas") o `minimo` ("50 m²", "7 asientos").
- En cada casillero numérico, `esAnio`: los números de 4 cifras entre 1990 y 2035 sueltos son ese casillero ("del 2019", "2020 en adelante").
- En la plantilla, `ordenes`: palabras que piden un orden y por qué casillero ("el más nuevo" → año, de mayor a menor; "el más grande" → m² cubiertos, de mayor a menor). "El más barato" lo resuelve el código para todas, porque el precio es común.
- En la plantilla, `frases` admite varias formas de decir lo mismo ("0 km", "0km", "cero km").

Los sinónimos que hoy están a nivel casillero y en realidad nombran una opción ("automático" en transmisión) pasan a la opción. A nivel casillero quedan solo las formas de nombrar el casillero ("km", "kilómetros"; "amb"; "habitaciones").

## Archivos

- Create: `src/ChatOmnicanal.Application/Catalog/Search/CatalogQuery.cs` — filtros genéricos, orden y descripción en castellano.
- Create: `src/ChatOmnicanal.Application/Catalog/Search/CatalogQueryParser.cs` — del mensaje a los filtros, leyendo la plantilla.
- Create: `src/ChatOmnicanal.Application/Catalog/Search/CatalogMatcher.cs` — filtrar, ordenar, aflojar filtros y armar los renglones.
- Delete: `src/ChatOmnicanal.Application/Catalog/CatalogQuery.cs` y `CatalogSearch.cs` (la versión solo para autos). `ICatalogSearchService` y `CatalogSearchResult` pasan a `Search/`, y el resultado suma `MatchIds` (para mandar fotos en el paso 4).
- Modify: `Templates/CatalogTemplate.cs` (campos nuevos), `autos.json`, `inmuebles.json`.
- Modify: `Infrastructure/Config/CatalogSearchService.cs` — usa la plantilla del negocio y la ficha nueva; sin adaptador.
- Modify: `CatalogSheet.cs` — se borra `ToLegacyAuto`.
- Test: `tests/ChatOmnicanal.Domain.Tests/Catalog/CatalogSearchTests.cs` (los casos de autos de hoy, ahora con fichas nuevas) y `RealEstateSearchTests.cs` (nuevo).

## Reglas del lector de mensajes (en orden)

1. Texto en minúscula, sin tildes ni signos. Si habla de su propio auto, de una oferta o de financiación, no es una búsqueda (igual que hoy).
2. **Nombres**: los valores que tienen los productos cargados en los casilleros que identifican (marca y modelo; tipo y barrio), y las opciones de esos casilleros con sus sinónimos. Primero los más largos ("onix plus" antes que "onix"), y se sacan del texto para que "2008" o "208" no se lean como año o precio.
3. **Frases del rubro** ("0 km", "4x4").
4. **Opciones** de los casilleros que filtran, con sus sinónimos.
5. **Sí/no**: el nombre del casillero o un sinónimo ("cochera", "garage"); "sin" o "no" adelante lo vuelve "no".
6. **Listas** (comodidades): cada opción nombrada tiene que estar.
7. **Números con nombre**: "2 ambientes", "menos de 60 mil km", "más de 50 m2", "hasta 100 mil de expensas". Con "hasta / menos de / máximo" es tope, con "más de / desde / mínimo" es piso, y sin nada se usa `comparar`.
8. **Año**, si la plantilla tiene un casillero `esAnio`.
9. **Precio**: lo que queda con moneda, "mil", "lucas", "millones" o una palabra de tope o piso. Un número suelto no es precio (teléfonos).
10. **Orden**: "el más barato" para todas; los de `ordenes` de la plantilla.
11. **Seguimiento**: si no nombra nada, se toman los nombres de los mensajes anteriores del cliente.

Sin ningún filtro ni orden, no hay búsqueda.

## Tareas

### Task 1: Formato de plantilla y sinónimos

- [ ] Agregar `Sinonimos` a `CatalogOption`; `Comparar` y `EsAnio` a `CatalogField`; `Ordenes` (`CatalogSortRule(IReadOnlyList<string> Palabras, string Campo, bool Descendente)`) a `CatalogTemplate`.
- [ ] Mover a las opciones los sinónimos que nombran opciones, en `autos.json` e `inmuebles.json`; sumar `comparar`, `esAnio`, `ordenes` y las variantes de `frases`.
- [ ] Test en `CatalogTemplatesTests`: toda regla de `ordenes` y toda `frase` apunta a un casillero que existe, y los valores de las frases son opciones de ese casillero.
- [ ] Correr los tests de dominio y hacer commit.

### Task 2: Buscador genérico

- [ ] Reescribir `CatalogSearchTests` con fichas nuevas (`CatalogSheet` con `valores`) y la plantilla `autos`. Se mantienen todos los casos de hoy y sus resultados esperados.
- [ ] Escribir `RealEstateSearchTests` con 8 propiedades y estos casos:
  - "depto 2 ambientes en alquiler en Nueva Córdoba hasta 600 mil" → los deptos de 2 ambientes en alquiler en ese barrio, hasta ARS 600.000;
  - "casa con cochera en venta" → casas en venta con cochera;
  - "algo que acepte mascotas" → solo las que aceptan;
  - "sin expensas" no rompe nada (sí/no sobre un número: se ignora);
  - "más de 60 m2" → por superficie cubierta;
  - "¿cuál es la más grande?" → ordenado por m² cubiertos de mayor a menor;
  - "¿tienen algo en Güemes?" sin propiedades en Güemes → ninguna, con las más parecidas;
  - "mi cel es 351 555-1234" → no es una búsqueda de precio.
- [ ] Ver que fallan; implementar `CatalogQuery`, `CatalogQueryParser` y `CatalogMatcher` con las reglas de arriba; ver que pasan.
- [ ] Commit.

### Task 3: Conectarlo

- [ ] `CatalogSearchService` toma la plantilla del negocio, lee las fichas de esa plantilla y llama al buscador nuevo. Se borra `ToLegacyAuto` y los archivos viejos.
- [ ] Correr todos los tests (dominio e integración).
- [ ] Commit.

### Task 4: Comparar con hoy

- [ ] Correr las 106 preguntas de Córdoba Motors contra el buscador nuevo (programa de diagnóstico en el directorio temporal, sin modelo de lenguaje) y comparar renglón por renglón con la foto tomada antes del cambio (`buscador-antes.txt`). Cada diferencia se revisa a mano: tiene que ser igual o mejor.
- [ ] Si quedan consultas de Groq, correr con el bot las 20 preguntas del 16/12 (`2026-12-16-busqueda-catalogo`) y guardar el resultado en `resultados/`.
- [ ] Reiniciar la API, subir la rama.
