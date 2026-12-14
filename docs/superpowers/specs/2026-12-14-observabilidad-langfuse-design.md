# Observabilidad de conversaciones con Langfuse — Diseño

**Fecha:** 2026-12-14
**Estado:** aprobado en charla, pendiente de revisión escrita

## Objetivo

Ver en Langfuse cada respuesta del bot (qué preguntó el cliente final, qué buscó en la base de conocimiento, qué le mandó a Groq y qué respondió) para:

1. Revisar conversaciones por negocio (tenant).
2. Armar bancos de preguntas (datasets) a partir de conversaciones reales, sobre todo las que el bot no supo resolver.
3. Diagnosticar si una mala respuesta viene de la búsqueda o del modelo.

Sentry sigue siendo la herramienta de errores; Langfuse es la de calidad de conversaciones. Conviven.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Datos personales | Se **enmascaran** antes de enviar (emails, teléfonos, DNI, CUIT, tarjetas). |
| Orígenes | Se trazan los tres, etiquetados: `origen:canal`, `origen:simulador`, `origen:evals`. |
| Mecanismo | **OpenTelemetry manual** (`System.Diagnostics.ActivitySource`) + exportador OTLP oficial hacia el endpoint OTEL de Langfuse. Sin SDK de terceros. |
| Entornos | Un solo proyecto de Langfuse; el entorno va como atributo (`development` / `production`). |
| Región | Langfuse Cloud EU (`https://cloud.langfuse.com`). |

## Forma de la traza

```
respuesta-bot            (type: agent)      entrada: mensaje del cliente · salida: respuesta final
 ├─ filtro-previo        (type: guardrail)  pasó / motivo
 ├─ busqueda-conocimiento(type: retriever)  documentos encontrados + similitud
 ├─ llamada-groq         (type: generation) prompt, respuesta, modelo, parámetros, tokens
 └─ filtro-posterior     (type: guardrail)  pasó / derivó a humano / motivo
```

Si el filtro previo frena el mensaje, la traza termina ahí (solo raíz + `filtro-previo`).

### Atributos de la traza (en el span raíz)

| Langfuse | Atributo OTEL | Valor |
|---|---|---|
| Nombre | `langfuse.trace.name` | `respuesta-bot` |
| Sesión | `langfuse.session.id` | `ConversationId` (si existe) |
| Usuario | `langfuse.user.id` | `ContactId` interno (nunca el teléfono) |
| Etiquetas | `langfuse.trace.tags` | `origen:<canal\|simulador\|evals>` y, si hay canal, `whatsapp` / `instagram` / `messenger` |
| Metadatos | `langfuse.trace.metadata.tenant_id`, `langfuse.trace.metadata.tenant_name` | id y nombre del negocio |
| Entorno | `langfuse.environment` (y `deployment.environment` en el resource) | `Langfuse:Environment` |
| Release | `langfuse.release` | `Sentry:Release` si está configurado |
| Entrada / salida | `langfuse.observation.input` / `langfuse.observation.output` | texto enmascarado |

### Nivel

- Derivación a humano o mensaje frenado por un filtro → `langfuse.observation.level = WARNING` en la raíz, con `status_message` = motivo.
- Excepción → `ERROR` (vía estado del span), y la excepción sigue su curso normal (Sentry la captura como hoy).

### Paso `busqueda-conocimiento`

- Entrada: mensaje enmascarado, `topK`, `minSimilarity`.
- Salida (JSON): lista de `{ documento, similitud }` y un fragmento corto (primeros ~200 caracteres) de cada chunk. El contenido de la base de conocimiento es del negocio, no del cliente final; no se enmascara.
- Metadato `cantidad_resultados` para poder filtrar las búsquedas vacías.

### Paso `llamada-groq`

- `langfuse.observation.type = generation`.
- Entrada: lista de mensajes (system + historial + usuario) como JSON; historial y mensaje del usuario enmascarados.
- Salida: respuesta enmascarada.
- Modelo: `gen_ai.request.model`; parámetros: `max_tokens`, `temperature`.
- Uso: `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`.
- Solo se crea si hay una traza del bot activa (`Activity.Current` de la fuente `ChatOmnicanal.Bot`). Las llamadas del juez de evaluaciones (`LlmJudge`) no generan trazas sueltas.

## Componentes

### Nuevos

1. **`BotTelemetry`** (Infrastructure): la `ActivitySource("ChatOmnicanal.Bot")`, las constantes con los nombres de atributos de Langfuse y helpers chicos para setear entrada/salida/nivel. Único lugar donde aparecen esos strings.
2. **`IPiiRedactor` / `PiiRedactor`** (interfaz en Application, implementación en Infrastructure): `string Redact(string text)`. Reemplaza por `[EMAIL]`, `[TELEFONO]`, `[DNI]`, `[CUIT]`, `[TARJETA]`. Sin dependencias, testeable aislado. No debe tocar precios, años ni kilometrajes.
3. **`AddLangfuseTelemetry(IConfiguration)`** (Infrastructure, llamado desde `AddInfrastructure`): registra OpenTelemetry con:
   - `AddSource("ChatOmnicanal.Bot")` únicamente (sin trazas HTTP/ASP.NET).
   - Exportador OTLP `HttpProtobuf` a `{BaseUrl}/api/public/otel/v1/traces`.
   - Headers: `Authorization: Basic base64(pk:sk)` y `x-langfuse-ingestion-version: 4`.
   - Procesador por lotes (por defecto del SDK; cola máx. 2048).
   - Resource con `service.name` (`chatomnicanal-api` / `chatomnicanal-worker` / `chatomnicanal-evals`) y `deployment.environment`.
   - Si falta `PublicKey` o `SecretKey`: no registra nada (apagado), igual que Sentry con `Dsn` vacío.
   - Log al arrancar: "Langfuse activado → host (entorno)" o "Langfuse apagado: faltan claves". Nunca loguea claves.

### Cambios

- **`BotRequest`**: suma `BotOrigin Origin = BotOrigin.Canal` y `Guid? ContactId = null` (opcionales al final, no rompen llamadas existentes). `BotOrigin` es un enum nuevo en Application (`Canal`, `Simulador`, `Evals`).
- **`ConversationStateRouter`**: pasa `Origin = Canal` y `ContactId = conversation.ContactId`.
- **`BotSimulateController`**: pasa `Origin = Simulador`.
- **`EvalRunner`**: pasa `Origin = Evals`; al terminar la corrida fuerza el envío (`ForceFlush` / dispose del `TracerProvider`) para no perder trazas.
- **`BotEngineService`**: abre la traza raíz y los spans de filtros y búsqueda; marca nivel según el resultado.
- **`GroqLlmProvider`**: abre el span de generación cuando corresponde.

### Configuración

```
Langfuse__BaseUrl     = https://cloud.langfuse.com
Langfuse__PublicKey   = pk-lf-...
Langfuse__SecretKey   = sk-lf-...
Langfuse__Environment = development | production
```

En `appsettings.json` quedan las claves vacías (apagado). Los valores reales van en variables de entorno o secretos de usuario; nunca en git.

### Paquetes

- `OpenTelemetry.Extensions.Hosting`
- `OpenTelemetry.Exporter.OpenTelemetryProtocol`

## Manejo de errores

- El envío es asíncrono y en lotes: una caída de Langfuse no demora ni rompe respuestas. Tras los reintentos del SDK, las trazas se descartan.
- La cola tiene tope, así que una caída larga no crece en memoria.
- El enmascarado nunca tira: ante una entrada nula o vacía devuelve tal cual.
- Langfuse y Sentry no comparten configuración; Sentry no se modifica.

## Pruebas

1. **`PiiRedactorTests`**: casos positivos (teléfonos `+54 9 351 555-1234`, `3515551234`, `0351 4555555`; mails; DNI `30.123.456` y `30123456`; CUIT `20-30123456-9`; tarjetas de 16 dígitos con y sin espacios) y negativos (`$ 12.500.000`, `2019`, `85.000 km`, `modelo 208`).
2. **Traza del bot**: un `ActivityListener` en el test escucha `ChatOmnicanal.Bot` (sin exportar) y verifica forma de la traza, sesión, usuario, etiquetas, tenant, tokens, texto enmascarado; y el caso de filtro previo que corta temprano con `WARNING`.
3. **Apagado**: sin claves, no se registra el `TracerProvider` y el bot responde igual.
4. **Punta a punta (manual)**: con claves locales, un mensaje desde "Probar bot" y una corrida de evals de Córdoba Motors; verificación con el MCP de Langfuse (listar trazas, chequear etiquetas, enmascarado y sesiones).

## Fuera de alcance (por ahora)

- Gestión de prompts en Langfuse (versionar el system prompt allá).
- Puntajes automáticos (LLM juez) sobre conversaciones reales.
- Botón 👍/👎 en el panel del negocio que mande puntajes a Langfuse.
- Subir el dataset de Córdoba Motors a Langfuse como dataset/experimento.

Todo esto se apoya en este trabajo y puede ser el siguiente paso.
