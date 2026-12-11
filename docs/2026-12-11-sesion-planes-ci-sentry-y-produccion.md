# Sesión 7 al 11 de diciembre de 2026: planes, CI, Sentry y camino a producción

Resumen de lo que se hizo, lo que se decidió y lo que falta. Para el equipo de PentaBot. Los términos técnicos en inglés van explicados.

---

## Resumen

1. **Error de permisos del panel de superadmin:** arreglado. Era una configuración de Clerk.
2. **Planes con límites reales:** Prueba, Un canal y Pack completo limitan canales, personas del equipo, cupo de conversaciones, simulación del bot y la etiqueta de anuncios. Se configuran desde el admin.
3. **Negocios:** los que ya existían pasaron a **Pack completo**. Los nuevos arrancan en **Prueba de 14 días**.
4. **CI (pruebas automáticas en GitHub):** cada cambio que se sube se compila y se prueba solo, en los tres repos.
5. **Sentry (registro de errores):** cuenta y proyectos creados, código listo y probado de punta a punta. Se activa en producción cargando el DSN.
6. **Lo que falta para tener clientes:** publicar la app (API, base y panel en un dominio fijo) y pasar la revisión de Meta. La recomendación es una VPS.

---

## 1. El error de permisos del panel de superadmin

**Qué pasaba:** el admin mostraba "Tu sesión no tiene permisos de superadmin" y no cargaba los negocios.

**Por qué:** el panel le pregunta a Clerk si sos superadmin y la respuesta es sí. Pero la API no consulta a Clerk: solo confía en lo que viene **adentro del token de sesión**, la "credencial firmada" que manda el panel, y ese dato no estaba.

**Solución, ya aplicada en la instancia de desarrollo de Clerk:** en *Sessions → Customize session token* se agregó:

```json
{ "superadmin_role": "{{user.public_metadata.role}}" }
```

> ⚠️ **Hay que repetirlo en la instancia de Producción de Clerk.**

---

## 2. Planes y límites

### Cómo funciona

| | Prueba | Un canal | Pack completo |
|---|---|---|---|
| Precio | Gratis, 14 días | USD 50/mes | USD 90/mes |
| Canales | No puede conectar | 1 (+ hasta 2 extra a USD 30) | 3 |
| Cupo de conversaciones por mes | No aplica | 500 | 1500 |
| Personas en el equipo (con el dueño) | 1 | 2 | 5 |
| Etiqueta "vino por anuncio" | No | No | Sí |
| Simulación del bot | 30 respuestas por día | Sin tope | Sin tope |

> ⚠️ **Los cupos y la cantidad de personas son provisorios.** Revisarlos en **Admin → Planes**.

- **Negocio nuevo:** arranca en Prueba. Carga su información y prueba el bot, pero no conecta canales. Cuando paga, el admin le asigna un plan.
- **Cupo del mes:** **nunca corta el servicio.** Avisa al 80% y al 100% en el panel del cliente y en la lista del admin.
- **Negocio suspendido o cancelado:** el bot no responde y los mensajes se guardan. Al reactivarlo, el bot retoma solo con el mensaje siguiente.
- **Plan "Un canal" con "Conectar con Facebook":** la página trae Messenger e Instagram, así que la app pregunta cuál conectar.
- **Negocios que ya existían:** pasaron a Pack completo con una migración.

### Dónde se configura

- **Admin → Planes:** los valores de cada plan, que valen para todos sus negocios.
- **Admin → un negocio → Configuración & Cupos:** un resumen que dice, valor por valor, si viene **"Del plan"** o si es **"De este negocio"**. Con **Editar** se cambia:
  - el plan y el estado,
  - el **cupo propio** (vacío = usa el del plan, **no** "sin límite"),
  - los **canales extra** (solo en Un canal),
  - la fecha de fin de la prueba, con un botón "+7 días".

### Base de datos local

- Se aplicaron las migraciones nuevas.
- Se borraron "Dev Tenant" y el usuario de desarrollo. Quedan `juanignacioruizr` (superadmin) y `pruebatest4712`.

Detalle técnico: `docs/superpowers/specs/2026-12-07-planes-y-limites-design.md` y `docs/superpowers/plans/2026-12-07-planes-y-limites.md`.

---

## 3. Invitar gente al equipo de un negocio

- El dueño invita desde **Configuración → Agentes**.
  - **Si el email ya tiene cuenta:** se suma directo.
  - **Si no tiene cuenta:** Clerk le manda un mail. Cuando se registra **con ese mismo email**, queda en el equipo sola.
- En Clerk no se crea nada por negocio: la relación persona–negocio vive en nuestra base.
- **En local:** el link del mail lleva al registro del panel, con `Clerk:InvitationRedirectUrl = http://localhost:5173/sign-up`.

> ⚠️ **En producción:** cargar `Clerk:InvitationRedirectUrl` con la URL real del panel y personalizar el mail de invitación en Clerk.

---

## 4. CI: pruebas automáticas en GitHub

### Qué corre

| Repo | Qué hace | Nombre del chequeo |
|---|---|---|
| `chatOmnicanal-api` | Compila y corre todas las pruebas, más de 280. Las de integración levantan su propia base en Docker. Si fallan, reintenta una vez. | **Compilar y probar** |
| `chatOmnicanal-web` | Chequea tipos, corre las pruebas y compila. | **Tipos, pruebas y build** |
| `ChatOmnicanal` (landing) | Compila, solo cuando cambia la landing. | Build |

**Cuándo corre:** en cada pull request y en cada cambio que entra a `main`. Una rama sola, sin pull request, no lo dispara.

### Problema encontrado y arreglado

- **El problema:** en GitHub fallaban casi todas las pruebas de la API. En la compu del equipo usan las claves guardadas localmente (*user-secrets*), y en GitHub no existen.
- **El arreglo:** ahora las pruebas usan su propia clave.
- **De paso:** la API **ya no arranca en producción si falta la clave de cifrado**. Antes arrancaba igual con una clave fija de desarrollo.

### Cómo se trabaja con ramas y pull requests

1. El cambio se hace en una **rama**, no en `main`, y se sube a GitHub.
2. En GitHub: **"Compare & pull request"** → **"Create pull request"**.
3. El CI corre solo dentro del pull request y queda ✅ o ❌.
4. Si está en verde: **"Merge pull request"** → **"Delete branch"**.
5. En la compu: `git checkout main` y `git pull`.

### Reglas de GitHub (pull request obligatorio)

Quedaron configuradas en la API y en el panel. **No se aplican** porque los repos son privados y la cuenta es gratis: GitHub pide pasar a **GitHub Team**, una organización paga de alrededor de USD 4 por usuario por mes.

- **Por ahora:** disciplina. Ramas, pull request y mergear solo en verde. El CI igual avisa.
- **Más adelante:** crear la organización "Pentajul" con GitHub Team y transferir los repos. Así el código queda a nombre de la empresa y las reglas se aplican.

Configuración de cada regla, por si hay que rehacerla:

- **Enforcement:** Active.
- **Target:** *Include default branch*.
- **Restrict deletions:** ✅
- **Block force pushes:** ✅
- **Require a pull request:** ✅, con **0 aprobaciones**.
- **Require status checks:** ✅, con el chequeo de la tabla de arriba **elegido de la lista**, no tipeado a mano.

En el repo de la landing **no** poner el chequeo como obligatorio, porque trabaría los demás pull requests.

> Para que Claude pueda abrir y mergear pull requests: instalar el CLI de GitHub desde **cli.github.com** (winget no funcionó) y correr `gh auth login`.

---

## 5. Sentry: registro de errores

### Qué está hecho

- **Cuenta:** pentabot321@gmail.com.
- **Organización:** **Pentajul** (`pentajul`), con los datos en Estados Unidos. Se entra por `pentajul.sentry.io`.
- **Proyectos creados**, cada uno con la alerta por mail cuando aparece un error nuevo:

| Proyecto | DSN |
|---|---|
| `pentabot-api` (ASP.NET Core) | `https://857902d51dd46e21ff9031fffa2fb8ae@o4512585372532736.ingest.us.sentry.io/4512585380397056` |
| `pentabot-panel` (React) | `https://0d5d2028ac1d80bae75ee690fb5c4df5@o4512585372532736.ingest.us.sentry.io/4512585380528128` |

- **En el código**, ya en `main`, API y panel:
  - Mandan los errores **solo si hay un DSN cargado**.
  - No mandan datos personales ni el contenido de los mensajes.
  - En la API, cada error lleva el negocio en el que pasó.
  - En el panel también se reportan los errores de pantalla.
- **Ruta de prueba:** `POST /api/admin/sentry-test`, solo superadmin. Provoca un error a propósito para comprobar que Sentry funciona.
- **Probado de punta a punta en local:** llegaron los errores de prueba de los dos proyectos y el de la ruta. También llegó un error real, cuando la base de datos local estaba apagada.
- **En la compu:** el programa de Sentry quedó instalado en `C:\Users\juani\.local\bin\sentry.exe`, con la sesión iniciada. Para cerrarla: `sentry auth logout`.

Los DSN se pueden compartir: solo sirven para *mandar* errores, no para leerlos.

### Qué falta (al publicar)

| Dónde | Variable | Valor |
|---|---|---|
| API (VPS) | `Sentry__Dsn` | DSN de `pentabot-api` |
| API (VPS) | `Sentry__Environment` | `production` |
| Vercel (panel) | `VITE_SENTRY_DSN` | DSN de `pentabot-panel` |
| Vercel (panel) | `VITE_SENTRY_ENVIRONMENT` | `production` |

- Las variables `VITE_` se leen al compilar, así que hay que volver a publicar el panel después de cargarlas.
- **Después de cada publicación:** llamar a `/api/admin/sentry-test` como superadmin y ver que llegue el mail.
- **Más adelante:** subir los *source maps* del panel, para que sus errores se lean con los nombres originales del código.

---

## 6. Qué falta para producción y para la revisión de Meta

### ¿Hay que publicar todo para la revisión de Meta?

**Sí.** La landing con privacidad y términos ya está publicada, pero Meta además necesita:

- **Los webhooks**, las direcciones por donde Meta manda cada mensaje. Las atiende la API.
- **Las direcciones de baja y de borrado de datos**, que también atiende la API.
- **El inicio de sesión con Facebook**, que solo funciona en un dominio fijo con HTTPS: el del panel.
- **Que los revisores puedan probar** cuando quieran, durante días o semanas.

### Dónde hospedar (recomendación)

- **Panel en Vercel, gratis.** Ya está preparado.
- **API y base de datos en una VPS chica** (2 núcleos y 4 GB alcanzan), con Caddy para el HTTPS automático. Hay que hacer copias diarias de la base fuera del servidor.
- **Alternativa sin administrar servidores:** Railway o Render. Cuesta más y hay que confirmar que la base soporte pgvector.

### Checklist

**Publicación**
- [ ] Definir el dominio: la landing dice `pentabot.site` y los documentos de Meta dicen `pentabot.com`.
- [ ] Contratar la VPS y publicar la API y la base. Publicar el panel en Vercel.
- [ ] Hacer que las migraciones se apliquen solas al publicar. Hoy no pasa.
- [ ] Cargar `Cors:AllowedOrigins` con el dominio real. Sin eso, el panel publicado no puede hablar con la API.
- [ ] Cargar las variables de producción:
  - la conexión a la base,
  - Clerk,
  - **`Encryption:Key`**, guardando una copia segura: si se pierde, hay que reconectar todos los canales,
  - Groq,
  - Embeddings,
  - las de Meta,
  - las de WhatsApp,
  - las de Sentry.
- [ ] Publicación automática (CD) y una prueba de humo después de cada publicación.

**Clerk de producción**
- [ ] Crear la instancia Production y configurar el DNS.
- [ ] Repetir el dato `superadmin_role` y darle el rol de superadmin a Juan.
- [ ] Cargar `InvitationRedirectUrl`.

**Meta**
- [ ] Reemplazar las direcciones de ngrok por las definitivas: inicio de sesión, webhooks, baja, borrado y dominios.
- [ ] En *Configuración de la app → Básica*: privacidad, términos, eliminación de datos, ícono, categoría y email.
- [ ] Felipe: activar "Permitir acceso a los mensajes" en @pentabot.ai, y seguir el trámite de Tech Provider.
- [ ] Pedir 8 permisos (`pages_show_list`, `pages_messaging`, `pages_manage_metadata`, `pages_read_engagement`, `instagram_basic`, `instagram_manage_messages`, `business_management`, `public_profile`) y 2 funciones (Human Agent y Business Asset User Profile Access), cada uno con texto y video.
- [ ] ⚠️ **Darles a los revisores una cuenta con un negocio en Pack completo.** Toda cuenta nueva arranca en Prueba y **no puede conectar canales**.

WhatsApp va aparte y más adelante: falta el alta autogestiva (*Embedded Signup*).

---

## 7. Lo siguiente en observabilidad (propuesto, no hecho)

1. Que `/health` también chequee la base y las tareas en segundo plano, y un monitoreo externo (UptimeRobot o Better Stack) que avise si la API se cae.
2. **Alertas del negocio**, las más importantes:
   - mensajes que entran y no reciben respuesta en N minutos,
   - token de Meta vencido (avisarle al dueño del negocio),
   - tareas fallidas,
   - errores del modelo de IA.
3. Logs ordenados (JSON), con el negocio y la conversación en cada línea.

---

## 8. Otros pendientes chicos

- El asistente de alta no le aclara a quien está en prueba que no puede conectar canales.
- El registro de auditoría muestra "PlanUpdated" con el nombre interno.
- Un negocio cancelado ve el aviso de "suspendido".
- En la prueba, las cargas de documentos no tienen tope.
- Reforzar la regla de "no inventar" productos ni precios en el bot, y probar con Messenger e Instagram reales.
- Que alguien revise los textos legales.
- En GitHub queda la rama vieja `ci/secretos-y-sentry` de la API, ya mergeada: se puede borrar.

---

## 9. Avisos sobre el entorno local

- **Herramientas que se pisan:** varias herramientas levantaban y cortaban la API al mismo tiempo (dos sesiones de Claude y Antigravity). **Conviene que una sola se encargue.**
- **Base de datos:** la base local (`api-postgres-1` en Docker) estuvo apagada más de un día sin que nadie lo notara. Si la API no arranca con "Failed to connect to 127.0.0.1:5436", la solución es `docker start api-postgres-1`.
- **Cómo levantar la API:**
  ```
  cd "C:\JUAN RUIZ\Trabajos\ChatOmnicanal\apps\api"
  dotnet run --project src/ChatOmnicanal.API --launch-profile http
  ```
