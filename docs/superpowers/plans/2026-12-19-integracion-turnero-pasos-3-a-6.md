# Integración con el turnero — Pasos 3 a 6 (registro de lo hecho)

19 de diciembre de 2026. Implementado de corrido a pedido del usuario. Diseño: `docs/superpowers/specs/2026-12-18-integracion-turnero-parte-1-design.md`.

Ramas `integracion-turnero` de la API (`chatOmnicanal-api`) y del panel (`chatOmnicanal-web`), en los worktrees `C:\JUAN RUIZ\Trabajos\integracion-turnero\pentabot-api` y `pentabot-web`.

## Paso 3 — Conexión

- **Tablas:** `turnero_connections` (la clave se cifra igual que los tokens de Meta), `chat_bookings` y `pending_booking_actions`.
- **`ITurneroClient` / `TurneroHttpClient`:** llama a `/api/integracion` del turnero y traduce los códigos de error a `TurneroError`. La dirección sale de `Turnero:BaseUrl`.
- **`InMemoryTurneroClient`:** turnero simulado con las mismas reglas, para pruebas y evaluaciones.
- **`/api/integrations/turnero`:** conectar, probar y desconectar.
- **Panel:** Configuración → Integraciones, con tres estados (sin conectar, conectado y clave que dejó de funcionar) y demo simulada.

## Paso 4 — Modelo con herramientas

- **`ToolCallingLoop`:** hasta 4 vueltas por mensaje y no depende del proveedor.
- **`ILlmProvider.CompleteRoundAsync`:** viene con una implementación por defecto que solo contesta texto, así los dobles de prueba siguen andando. `GroqLlmProvider` la implementa con llamada a funciones.

## Paso 5 — Herramientas de turnos

- **Herramientas:** `ver_servicios`, `ver_horarios`, `mis_turnos` y `proponer_reserva`, `proponer_cancelacion` y `proponer_reprogramacion`.
  - Reciben nombres, no ids, porque el historial guarda solo texto. El código los resuelve contra el turnero.
- **Confirmación en dos pasos:** el "sí" o el "no" claro (`BookingConfirmation`) se resuelve antes de llamar al modelo.
  - La propuesta vence a los 30 minutos y entonces se revisa de nuevo.
  - Si una persona toma el control, la propuesta se descarta.
- **Qué turnos se pueden gestionar:** en WhatsApp, los del número del chat; en Instagram y Messenger, solo los sacados en esa conversación.
- **El simulador** consulta pero no reserva.
- **Turnero caído o clave revocada:** el bot deriva con el motivo `TurneroNoDisponible` y la conexión queda marcada como inválida.
- **Panel:** marcas "Turno reservado / cancelado / cambiado" en la conversación.

## Paso 6 — Negocio de ejemplo y evaluación

- **Dataset `datasets/estetica-luz`:** incluye `turnero.json`, una agenda simulada.
- **Evaluación:** cada mensaje puede indicar `turneroAccion`, y las conversaciones son conversaciones reales de WhatsApp.
- **Resultado:** 12 de 12, después de tres ajustes de instrucciones y de cortesías en el sí/no. En ningún caso se tocó la agenda sin un "sí".

## Verificación final

| Repo | Resultado |
|---|---|
| API | 326 unitarias y 234 de integración, compilación |
| Panel | 98 pruebas, tipos y compilación |
| Turnero backend | 214 unitarias y 71 de integración |
| Turnero frontend | compilación |

## Pendiente (fuera de esta parte)

- **Prueba de punta a punta con el turnero real** (no el simulado) y mensajes reales por WhatsApp e Instagram. Hace falta levantar el turnero con su base y un número de WhatsApp de prueba.
- Parte 2 (recordatorios por WhatsApp) y parte 3 (el personal por WhatsApp).
- Juntar las ramas con `main`.
