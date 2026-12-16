# Observabilidad con Langfuse — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada respuesta del bot (canal, simulador y evals) llega a Langfuse como una traza con sus pasos, con los datos personales enmascarados.

**Architecture:** `ActivitySource("ChatOmnicanal.Bot")` propia en Infrastructure; `BotEngineService` abre la traza raíz y los pasos (filtros, búsqueda, generación); `GroqLlmProvider` le suma modelo y parámetros al paso de generación activo. OpenTelemetry exporta por OTLP/HTTP al endpoint de Langfuse solo si hay claves.

**Tech Stack:** .NET 8, `System.Diagnostics.ActivitySource`, `OpenTelemetry.Extensions.Hosting` 1.9.0, `OpenTelemetry.Exporter.OpenTelemetryProtocol` 1.9.0, xUnit, Testcontainers.

**Spec:** `docs/superpowers/specs/2026-12-14-observabilidad-langfuse-design.md`

**Repo:** `apps/api` (repo git propio), rama `observabilidad-langfuse`.

## Ajuste respecto del spec

El paso `llamada-groq` lo abre `BotEngineService` alrededor de `ILlmProvider.GenerateCompletionAsync` (entrada = mensajes enmascarados, salida, tokens). `GroqLlmProvider` solo agrega `gen_ai.request.model`, `max_tokens` y `temperature` al paso activo vía `BotTelemetry.EnrichGeneration`. Motivo: así el paso existe con cualquier proveedor (incluido el falso de las pruebas) y se puede verificar. El juez de evals sigue sin generar trazas: llama al proveedor fuera de una traza del bot y `EnrichGeneration` no hace nada si no hay paso de generación activo.

## Archivos

| Acción | Archivo | Responsabilidad |
|---|---|---|
| Crear | `src/ChatOmnicanal.Application/BotEngine/BotOrigin.cs` | enum `Canal`, `Simulador`, `Evals` |
| Crear | `src/ChatOmnicanal.Application/BotEngine/IPiiRedactor.cs` | `string Redact(string text)` |
| Crear | `src/ChatOmnicanal.Infrastructure/Telemetry/PiiRedactor.cs` | regex de mails, tarjetas, CUIT, teléfonos, DNI |
| Crear | `src/ChatOmnicanal.Infrastructure/Telemetry/BotTelemetry.cs` | fuente, nombres de atributos, helpers |
| Crear | `src/ChatOmnicanal.Infrastructure/Telemetry/LangfuseTelemetry.cs` | `LangfuseSettings` + `AddLangfuseTelemetry` + log de arranque |
| Modificar | `BotRequest.cs` | `BotOrigin Origin = Canal`, `Guid? ContactId = null` |
| Modificar | `BotEngineService.cs` | traza raíz y pasos |
| Modificar | `GroqLlmProvider.cs` | `EnrichGeneration`, constante `HistoryTurns` |
| Modificar | `ConversationStateRouter.cs`, `BotSimulateController.cs`, `EvalRunner.cs` | origen y contacto |
| Modificar | `Evals/Program.cs` | activa y vacía el `TracerProvider` |
| Modificar | `Infrastructure/DependencyInjection.cs` | registra redactor + telemetría |
| Modificar | `appsettings.json` (API, Worker, Evals) | sección `Langfuse` vacía |
| Test | `tests/ChatOmnicanal.Domain.Tests/BotEngine/PiiRedactorTests.cs` | casos positivos y negativos |
| Test | `tests/ChatOmnicanal.Domain.Tests/BotEngine/LangfuseTelemetryTests.cs` | apagado / prendido |
| Test | `tests/ChatOmnicanal.Integration.Tests/Telemetry/BotTraceTests.cs` | forma de la traza con `ActivityListener` |

## Task 1: Enmascarado de datos personales

- [ ] Escribir `PiiRedactorTests` (Theory positivos: `+54 9 351 555-1234`, `3515551234`, `0351 4555555`, `juan.perez@gmail.com`, `30.123.456`, `30123456`, `20-30123456-9`, `4509 9535 6623 3704`, `4509953566233704`; negativos: `$ 12.500.000`, `2019`, `85.000 km`, `modelo 208`; nulo/vacío devuelve igual).
- [ ] Correr: `dotnet test tests/ChatOmnicanal.Domain.Tests --filter PiiRedactorTests` → falla (no compila).
- [ ] Crear `IPiiRedactor` y `PiiRedactor`. Orden de reemplazo: email → tarjeta (16 dígitos en grupos de 4) → CUIT (`\d{2}-\d{8}-\d`) → teléfono (10 a 15 dígitos con separadores espacio/guion/paréntesis, `+` opcional, sin puntos) → DNI (`\d{1,2}.\d{3}.\d{3}` o 7-8 dígitos sueltos; nunca después de `$`).
- [ ] Correr los tests → pasan. Commit `feat(observabilidad): enmascarado de datos personales`.

## Task 2: Telemetría y configuración

- [ ] Escribir `LangfuseTelemetryTests`: sin claves `sp.GetService<TracerProvider>()` es null; con claves no es null; `LangfuseSettings.From` arma endpoint `{BaseUrl}/api/public/otel/v1/traces` y header `Basic base64(pk:sk)`.
- [ ] Agregar paquetes OpenTelemetry 1.9.0 a Infrastructure.
- [ ] Crear `BotTelemetry` (fuente `ChatOmnicanal.Bot`, constantes `langfuse.*`, `StartTrace`, `StartStep`, `SetInput`, `SetOutput`, `Warn`, `EnrichGeneration`) y `LangfuseTelemetry` (`LangfuseSettings.From(config)`, `AddLangfuseTelemetry`, hosted service que loguea "Langfuse activado → host (entorno)" / "Langfuse apagado: faltan claves").
- [ ] `service.name` = `Langfuse:ServiceName` o, si falta, el nombre del ensamblado de entrada en minúsculas con `-` (`chatomnicanal-api`, `chatomnicanal-worker`, `chatomnicanal-evals`).
- [ ] Registrar en `AddInfrastructure`; secciones `Langfuse` vacías en appsettings.
- [ ] Tests pasan. Commit `feat(observabilidad): exportación a Langfuse por OpenTelemetry`.

## Task 3: Traza del bot

- [ ] `BotOrigin`, campos nuevos en `BotRequest`.
- [ ] Escribir `BotTraceTests` (integración, Postgres en contenedor): `ActivityListener` sobre `ChatOmnicanal.Bot`; (a) mensaje normal con origen simulador y contacto → raíz `respuesta-bot` con hijos `filtro-previo`, `busqueda-conocimiento`, `llamada-groq`, `filtro-posterior`; tags `origen:simulador`; tenant id y nombre; tokens 25/10; mail del mensaje enmascarado en la entrada; (b) "Pasame con un asesor" → solo raíz + `filtro-previo`, nivel `WARNING`; (c) canal WhatsApp → tags `origen:canal` y `whatsapp`, sesión = conversación, usuario = contacto.
- [ ] Implementar en `BotEngineService` y `GroqLlmProvider`.
- [ ] Pasar origen/contacto en router, simulador y evals; Evals resuelve el `TracerProvider` al armar servicios y lo vacía (`ForceFlush`) al terminar cada variante.
- [ ] `dotnet build` + suite completa. Commit `feat(observabilidad): traza de cada respuesta del bot`.

## Task 4: Verificación punta a punta

- [ ] Levantar la API con las claves de user-secrets, mandar un mensaje con "Probar bot" (o `POST /api/bot/simulate`).
- [ ] Con el MCP de Langfuse: listar observaciones recientes, chequear nombres, etiquetas, tenant, enmascarado y tokens.
