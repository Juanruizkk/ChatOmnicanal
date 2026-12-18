# Integración con el turnero — Parte 1: los clientes sacan turno por chat

18 de diciembre de 2026

## Para qué

Un negocio de turnos (peluquería, estética, consultorio) que usa TurneroApp conecta su cuenta con PentaBot. Desde ese momento, su bot puede:

- mostrar servicios y horarios libres;
- reservar;
- dejar que el cliente vea, cancele y reprograme sus turnos.

Todo desde WhatsApp, Instagram o Messenger, con el panel de atención de PentaBot.

PentaBot habla con los clientes. El turnero sigue manejando la agenda, la caja y los profesionales.

## Alcance

La integración completa tiene tres partes, cada una con su propio diseño:

1. **Este documento:** los clientes sacan, ven, cancelan y reprograman turnos por chat.
2. Recordatorios por WhatsApp, 24 h y 3 h antes, con plantillas aprobadas por Meta.
3. El personal por WhatsApp: agenda del profesional y marcar turnos como completados.

Fuera de la integración por ahora: **señas con MercadoPago**.

No se usa como referencia el bot anterior en Python (`TurneroAPP/bot-service`), que ya no se mantiene. Las direcciones `/api/internal/...` que usaba no existen en el backend actual.

## Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Cómo se conectan los dos sistemas | Una clave que genera el turnero y el dueño pega en PentaBot | El dueño lo hace solo, puede revocarla, y no depende de unificar los inicios de sesión. |
| Quién gestiona turnos existentes | En WhatsApp, por el número del chat. En Instagram o Messenger, solo los turnos sacados en ese mismo chat | WhatsApp garantiza el número. En Instagram cualquiera podría escribir el teléfono de otro. |
| Cómo se elige profesional | Se ofrecen los primeros horarios libres de cualquiera, diciendo con quién. Si el cliente pide a alguien, se filtra | Es lo más rápido para el cliente y llena mejor la agenda. |
| Cómo actúa el bot | El modelo usa herramientas. Lo que cambia algo se hace en dos pasos, y la confirmación la ejecuta el código | Charla natural, y el modelo no puede reservar ni cancelar por su cuenta. |

## 1. Cambios en el turnero (repositorio `TurneroAPP/backend` y su panel)

### Clave de integración

- Nueva pantalla **Ajustes → Integraciones → PentaBot**, para el dueño y el rol administrativo, con:
  - "Generar clave": se muestra una sola vez;
  - "Revocar";
  - fecha de creación y del último uso.
- Se guarda solo un hash de la clave, nunca la clave legible.
- Una sucursal tiene como máximo una clave activa. Generar una nueva revoca la anterior.
- La clave identifica a la sucursal: todo lo que se pida con ella queda limitado a esa sucursal.

### Direcciones nuevas `/api/integracion/...`

Exigen el encabezado `X-Api-Key` con una clave activa. Sin clave, con una revocada o con una inexistente, responden 401. Todas registran el último uso.

| Dirección | Qué devuelve o hace |
|---|---|
| `GET /conexion` | Id, nombre y slug de la sucursal de la clave. Es lo que usa PentaBot para conectar y para "Probar conexión". |
| `GET /negocio` | Nombre, zona horaria, moneda, horarios, `PermiteCancelacionCliente`, `HorasMinimasCancelacion`, `ModoConfirmacionTurnos`, anticipación mínima y días máximos de reserva. |
| `GET /servicios` | Servicios activos: id, nombre, duración, precio, días en que se presta y profesionales que lo hacen. |
| `GET /horarios?servicioId&desde&dias&profesionalId?` | Horarios libres de varios días, agrupados por día. Por cada horario, **todos** los profesionales libres, con id y nombre. Respeta anticipación mínima, días máximos, buffer, días del servicio y días y servicios de cada profesional. `dias` tiene un tope (por ejemplo 14). |
| `POST /turnos` | Reserva. Recibe nombre, apellido opcional, teléfono, servicio, profesional, inicio y canal (`WhatsApp`, `Instagram` o `Messenger`). Busca o crea al cliente por teléfono, como la reserva web. Guarda `Origen = Chat` (valor nuevo de `OrigenTurno`) y el canal. Respeta `ModoConfirmacionTurnos`: devuelve el turno con su estado (confirmado o pendiente). Si el horario se ocupó, responde 409. |
| `GET /turnos?telefono` | Próximos turnos de ese teléfono (no cancelados): id, servicio, profesional, inicio y estado. |
| `GET /turnos/{id}` | Un turno, si es de la sucursal. |
| `POST /turnos/{id}/cancelar` | Cancela si `PermiteCancelacionCliente` y faltan al menos `HorasMinimasCancelacion`. Si no se puede, responde 422 con un código de motivo (`cancelacion_no_permitida`, `fuera_de_plazo`). |
| `POST /turnos/{id}/reprogramar` | Recibe el nuevo inicio y el profesional. Aplica las mismas reglas de plazo que cancelar, y además el horario nuevo tiene que estar libre (409 si no). |

Los errores devuelven `{ codigo, mensaje }`, con códigos fijos para que PentaBot sepa explicar cada caso.

Las direcciones públicas de la web de reservas (`/api/publico/...`) no cambian.

## 2. Cambios en PentaBot: conexión y datos

### Pantalla "Integraciones"

En Configuración → Integraciones, una tarjeta "Turnero" con tres estados:

- **Desconectado:** un campo para pegar la clave y el botón "Conectar". PentaBot llama a `GET /conexion`; si anda, guarda la conexión y muestra "Conectado a *{nombre}*".
- **Conectado:** el nombre de la sucursal, la fecha de conexión, y los botones "Probar conexión" y "Desconectar".
- **Con error** (401 del turnero): un aviso en rojo, "La clave dejó de funcionar; generá una nueva en el turnero", con el campo para pegar otra.

Las maquetas se eligen en imágenes cuando se llegue a este paso.

### Datos, siempre por negocio (`TenantId`)

| Tabla | Para qué | Campos principales |
|---|---|---|
| `turnero_connections` | La conexión del negocio | clave cifrada con el mismo servicio de cifrado que los tokens de Meta, nombre de la sucursal, estado (`Activa`, `ClaveInvalida`), fecha de conexión, último error |
| `chat_bookings` | Turnos sacados o tocados en cada conversación | id de conversación, id del turno en el turnero, servicio, profesional, inicio, estado |
| `pending_booking_actions` | La acción que espera el sí del cliente; como máximo una por conversación | tipo (`Reservar`, `Cancelar`, `Reprogramar`), datos en JSON, texto del resumen mostrado, fecha de creación, vencimiento (30 minutos) |

La dirección del turnero no la carga el dueño: es la configuración del servidor `Turnero:BaseUrl`.

### Cliente del turnero

`ITurneroClient`, en Application, con su implementación HTTP en Infrastructure:

- Expone un método por cada dirección de la sección 1.
- Traduce las respuestas a resultados con motivo: `HorarioOcupado`, `CancelacionNoPermitida`, `FueraDePlazo`, `ClaveInvalida`, `NoDisponible`.
- Ante un 401, marca la conexión como `ClaveInvalida`.

### En el panel de Conversaciones

Cuando el bot reserva, cancela o reprograma, se guarda un mensaje de sistema en la conversación, como el de "desde acá atiende una persona". Por ejemplo: "Turno reservado: Corte, jueves 15/1 10:00 con Ana".

### Planes

La integración está disponible en todos los planes. Si se quiere limitar, se suma a los límites de planes existentes.

## 3. El bot con herramientas

### Cuándo

Solo si el negocio tiene una conexión `Activa`. Si no, el flujo actual de `BotEngineService` no cambia.

### Modelo con herramientas

`ILlmProvider` suma un método para conversar con herramientas:

- Recibe las instrucciones, la charla, el mensaje, la lista de herramientas y quién las ejecuta.
- Repite hasta que el modelo responde con texto, con un máximo de **4 vueltas** por mensaje.
- Se implementa sobre la llamada a funciones de la API compatible con OpenAI, que usan Groq y OpenRouter.
- Si se agotan las vueltas, el mensaje se deriva a una persona.

### Herramientas

| Herramienta | Argumentos | Qué hace |
|---|---|---|
| `ver_servicios` | — | Servicios con duración y precio. |
| `ver_horarios` | servicio, desde (opcional), profesional (opcional) | Hasta 6 horarios libres, los primeros desde la fecha, con los profesionales de cada uno. Si no hay en el rango, busca hacia adelante hasta los días máximos. |
| `mis_turnos` | — | En WhatsApp, `GET /turnos?telefono` con el número del chat. En Instagram y Messenger, los turnos de `chat_bookings` de esa conversación. |
| `proponer_reserva` | servicio, día, hora, profesional, nombre, teléfono | Revisa en el turnero que el horario siga libre, valida los datos y guarda la acción pendiente. Devuelve el resumen para que el bot pregunte. |
| `proponer_cancelacion` | turno | Revisa que el turno sea gestionable desde este chat y guarda la acción pendiente. |
| `proponer_reprogramacion` | turno, día, hora, profesional | Revisa el turno y el horario nuevo y guarda la acción pendiente. |

No hay herramienta para confirmar.

### Confirmación en dos pasos

Al recibir un mensaje, **antes** de llamar al modelo:

1. Si hay una acción pendiente **vencida**, se descarta.
2. Si hay una vigente y el mensaje es un **sí claro**, el código la ejecuta contra el turnero y responde con el resultado, sin pasar por el modelo. Un sí claro es un mensaje corto de aceptación sin otro pedido: "sí", "dale", "ok", "confirmo", "perfecto", "de una".
3. Si es un **no claro** ("no", "mejor no", "cancelá eso"), se descarta y el bot pregunta qué prefiere.
4. Si dice otra cosa, la acción sigue pendiente y el modelo continúa la charla. Una nueva propuesta reemplaza a la anterior.

Si la ejecución falla porque el horario se ocupó, el bot lo dice y ofrece los horarios libres más cercanos (llama a `ver_horarios` por código).

### Controles

- **Datos inventados:** las herramientas solo aceptan ids de servicios, profesionales, horarios y turnos que aparecieron en resultados anteriores de la misma conversación. Si no, devuelven un error que le pide al modelo consultar de nuevo.
- **Instagram y Messenger:** `proponer_cancelacion` y `proponer_reprogramacion` solo aceptan turnos que estén en `chat_bookings` de esa conversación. Si no, el bot explica que lo haga por WhatsApp o deriva.
- **Teléfono:** en Instagram y Messenger se exige uno con forma de teléfono argentino. Se normaliza igual que lo guarda el turnero.
- **Persona a cargo:** si una persona del equipo tomó el control, el bot no actúa y cualquier acción pendiente se descarta.
- **Turnero caído o clave inválida:** el bot avisa que ahora no puede tomar turnos y deriva con el motivo `TurneroNoDisponible`.

### Instrucciones del bot (sección nueva, solo con turnero conectado)

- Ofrecer solo horarios devueltos por `ver_horarios`.
- Para reservar, cancelar o reprogramar, usar la herramienta `proponer_*` y preguntar si confirma.
- Nunca decir que algo quedó hecho: eso lo dice el sistema.
- Con modo de confirmación manual, aclarar que el negocio confirma el turno.
- Si no se puede cancelar, explicar la regla del negocio.
- Las horas están en la zona horaria del negocio (Argentina).

### Lo que no cambia

La memoria del bot, el catálogo, las derivaciones, las quejas, la vuelta al bot y las fotos.

### Observabilidad

Cada herramienta es un paso en Langfuse, con los argumentos, la respuesta del turnero y la duración. El enmascarado de datos personales sigue aplicando a teléfonos y nombres.

### Costo

Un mensaje con herramientas usa de 2 a 4 llamadas al modelo. Con el límite gratis de Groq (100 por día) alcanza para pruebas. Para clientes reales hace falta OpenRouter.

## 4. Casos difíciles

| Caso | Comportamiento |
|---|---|
| El horario se ocupa entre la propuesta y el sí | El turnero responde 409; el bot lo dice y ofrece los horarios más cercanos. |
| El sí llega después de 30 minutos | La propuesta venció. El bot revisa y vuelve a proponer. |
| No hay horarios en los días pedidos | Se busca hacia adelante hasta los días máximos y se informa el primero. |
| Cancelación no permitida o fuera de plazo | Se explica la regla y se ofrece una persona. |
| Instagram pide gestionar un turno ajeno al chat | Se explica que lo haga por WhatsApp o se deriva. |
| Pedidos que el turnero no cubre (varias personas, a domicilio) | Se deriva como pedido especial. |
| Se desconecta la integración en medio de una charla | Se descarta lo pendiente y se deriva. |
| Una persona tomó el control | El bot no actúa y se descarta lo pendiente. |

## 5. Pruebas

- **Turnero:**
  - clave: sin clave, revocada o de otra sucursal, responde 401;
  - horarios con todos los profesionales libres y respetando la configuración;
  - reserva con `Origen = Chat`, en modo automático y manual;
  - reglas de cancelación y reprogramación;
  - 409 por horario ocupado.
- **PentaBot sin modelo**, con un turnero simulado:
  - confirmación en dos pasos (sí claro, no claro, otra cosa, vencida, reemplazo);
  - rechazo de ids inventados;
  - regla de Instagram;
  - turnero caído y clave inválida (cambia el estado de la conexión);
  - persona a cargo;
  - mensajes de sistema en la conversación.
- **Pantalla Integraciones:** conectar, probar, desconectar y clave inválida.
- **Conversaciones con el modelo real:**
  - **Negocio de ejemplo nuevo:** una estética ficticia con 3 profesionales y servicios en distintos días, y una agenda simulada.
  - **Cómo se corre:** con la herramienta de evaluaciones.
  - **Qué se mide:**
    - si reserva lo pedido;
    - si nunca ejecuta sin un sí;
    - si ofrece solo horarios reales;
    - si deriva cuando corresponde;
    - si respeta la regla de Instagram.

## 6. Orden de trabajo

Cada paso se puede probar por separado. Se trabaja en los worktrees de `C:\JUAN RUIZ\Trabajos\integracion-turnero`:

| Carpeta | Rama |
|---|---|
| `turnero-backend` | `integracion-pentabot` |
| `pentabot-api` | `integracion-turnero` |
| `pentabot-web` | `integracion-turnero` |

1. **Turnero:** clave de integración, con su pantalla y su verificación.
2. **Turnero:** direcciones `/api/integracion/...`.
3. **PentaBot:** conexión (tablas, `ITurneroClient` y pantalla Integraciones).
4. **PentaBot:** modelo con herramientas en general (`ILlmProvider` y el ciclo de hasta 4 vueltas), probado sin turnero.
5. **PentaBot:** herramientas de turnos, confirmación en dos pasos y mensajes de sistema.
6. **Negocio de ejemplo y evaluación**, y prueba real por WhatsApp e Instagram contra el turnero local.

## Lo que hace falta de afuera

- **Para probar WhatsApp de punta a punta:** un número de WhatsApp de prueba conectado a PentaBot. Instagram y Messenger ya funcionan en pruebas.
- **Para clientes reales:** OpenRouter, por el consumo de llamadas al modelo.
