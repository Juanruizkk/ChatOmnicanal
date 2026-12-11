# 📌 Pendiente de leer — Planes, CI y camino a producción

*Sesión del 7 al 8 de diciembre de 2026. Resumen de lo que se hizo, lo que se decidió y lo que falta.*

Para el equipo de PentaBot. Los términos técnicos en inglés van explicados.

---

## Resumen en 5 líneas

1. Se arregló el error de permisos del panel de superadmin. Era una configuración de Clerk.
2. Los **planes** (Prueba, Un canal, Pack completo) ahora **limitan de verdad**: canales, personas del equipo, cupo de conversaciones, simulación del bot y etiqueta de anuncios. Se configuran desde el admin.
3. Los negocios que ya existían pasaron a **Pack completo**. Los nuevos arrancan en **Prueba de 14 días**.
4. Hay un **CI**: cada cambio que se sube a GitHub se compila y se prueba solo. Además quedó preparado **Sentry**, el registro de errores, para activarlo cuando haya cuenta.
5. Para tener clientes falta sobre todo **publicar la app** (API, base y panel en un dominio fijo) y **pasar la revisión de Meta**. Hay que decidir dónde hospedar: la recomendación es una VPS.

---

## 1. El error de permisos del panel de superadmin

**Qué pasaba:** el panel de admin mostraba "Tu sesión no tiene permisos de superadmin" y no cargaba los negocios.

**Por qué:** el panel le pregunta a Clerk si sos superadmin y la respuesta es sí. Pero la API no consulta a Clerk: confía solo en lo que viene **adentro del token de sesión**, la "credencial firmada" que manda el panel en cada pedido. Ese token no traía el dato del rol.

**Solución, ya aplicada en la instancia de desarrollo:** en Clerk → *Sessions* → *Customize session token* se agregó:

```json
{ "superadmin_role": "{{user.public_metadata.role}}" }
```

> ⚠️ **Hay que repetirlo en la instancia de Producción de Clerk** cuando se cree.

---

## 2. Planes y límites

### Cómo funciona ahora

| | Prueba | Un canal | Pack completo |
|---|---|---|---|
| Precio | Gratis, 14 días | USD 50/mes | USD 90/mes |
| Canales | No puede conectar | 1 (+ hasta 2 extra a USD 30) | 3 |
| Cupo de conversaciones por mes | No aplica | 500 | 1500 |
| Personas en el equipo (con el dueño) | 1 | 2 | 5 |
| Etiqueta "vino por anuncio" | No | No | Sí |
| Simulación del bot | 30 respuestas por día | Sin tope | Sin tope |

> ⚠️ **Los cupos y la cantidad de personas son provisorios.** Revisarlos en **Admin → Planes**.

- **Negocio nuevo:** arranca en Prueba. Puede cargar toda su información y probar el bot, pero no conectar canales. Cuando paga, el admin le asigna un plan a mano.
- **Cupo del mes:** **nunca corta el servicio.** Avisa al 80% y al 100% en el panel del cliente, y en la lista de negocios del admin.
- **Negocio suspendido o cancelado:** el bot no responde y los mensajes se guardan. Al reactivarlo, el bot retoma solo con el mensaje siguiente.
- **Conectar con Facebook en el plan "Un canal":** la página trae Messenger e Instagram, así que la app pregunta cuál conectar.
- **Negocios que ya existían:** pasaron a Pack completo con una migración, para que a nadie se le corte nada.

### Qué se configura y dónde

- **Admin → Planes:** los valores de cada plan. Valen para todos los negocios de ese plan.
- **Admin → un negocio → Configuración & Cupos:** muestra un resumen de lo que aplica a ese negocio. Cada valor dice si viene **"Del plan"** o si es **"De este negocio"**. Con **Editar** se cambia:
  - el plan y el estado,
  - un **cupo propio** (si queda vacío, usa el del plan; **no significa "sin límite"**),
  - los **canales extra** (solo en Un canal),
  - la fecha de fin de la prueba, con un botón "+7 días".

### Base de datos local

- Se aplicaron las migraciones nuevas.
- Se borró el negocio de prueba "Dev Tenant" y el usuario de desarrollo.
- Quedan los usuarios `juanignacioruizr` (superadmin) y `pruebatest4712`.

Detalle técnico completo: `docs/superpowers/specs/2026-12-07-planes-y-limites-design.md` y `docs/superpowers/plans/2026-12-07-planes-y-limites.md`.

---

## 3. Invitar gente al equipo de un negocio

- El dueño invita desde **Configuración → Agentes**.
  - **Si el email ya tiene cuenta:** se suma directo, sin mail.
  - **Si no tiene cuenta:** Clerk le manda un mail de invitación. Cuando la persona se registra **con ese mismo email**, queda en el equipo sola.
- En Clerk no se crea nada por negocio. Clerk solo maneja usuarios y mails; la relación persona–negocio vive en nuestra base.
- **Configurado en local:** el link del mail lleva a la pantalla de registro del panel, con `Clerk:InvitationRedirectUrl = http://localhost:5173/sign-up`.

> ⚠️ **En producción** hay que poner `Clerk:InvitationRedirectUrl` con la URL real del panel, y personalizar el mail de invitación con la marca en Clerk.

---

## 4. Qué falta para producción y para la revisión de Meta

### ¿Hay que publicar todo para pedir la revisión de Meta?

**Sí.** La landing con privacidad y términos ya está publicada, pero Meta además necesita:

- **Los webhooks**, las direcciones por donde Meta manda cada mensaje. Las atiende la API.
- **Las direcciones de baja y de borrado de datos**, que también atiende la API, no la landing.
- **El inicio de sesión con Facebook**, que solo funciona en un dominio fijo con HTTPS: el del panel.
- **Que los revisores puedan probar** cuando quieran, durante días o semanas. No puede depender de una compu prendida con ngrok.

### Dónde hospedar (recomendación)

- **Panel en Vercel, gratis.** Ya está preparado.
- **API y base de datos en una VPS chica** (2 núcleos y 4 GB alcanzan), con Caddy para el HTTPS automático. Hay que hacer copias diarias de la base fuera del servidor.
- **Alternativa sin administrar servidores:** Railway o Render. Cuesta más por mes y hay que confirmar que la base soporte pgvector.

### Checklist

**Publicación**
- [ ] Definir el dominio: la landing dice `pentabot.site` y los documentos de Meta dicen `pentabot.com`.
- [ ] Contratar la VPS y publicar la API y la base. Publicar el panel en Vercel.
- [ ] Hacer que las migraciones se apliquen solas al publicar. Hoy no pasa.
- [ ] Cargar `Cors:AllowedOrigins` con el dominio real. Sin eso, el panel publicado no puede hablar con la API.
- [ ] Cargar las variables de producción:
  - la conexión a la base,
  - Clerk,
  - **`Encryption:Key`**, de la que hay que guardar una copia segura: si se pierde, hay que reconectar todos los canales,
  - Groq,
  - Embeddings,
  - las de Meta,
  - las de WhatsApp.

**Clerk de producción**
- [ ] Crear la instancia Production y configurar el DNS.
- [ ] Repetir el dato `superadmin_role` y darle el rol de superadmin a Juan.

**Meta**
- [ ] Reemplazar las direcciones de ngrok por las definitivas: inicio de sesión, webhooks, baja, borrado y dominios.
- [ ] En *Configuración de la app → Básica*: privacidad, términos, eliminación de datos, ícono, categoría y email.
- [ ] Felipe: activar "Permitir acceso a los mensajes" en Instagram @pentabot.ai, y seguir el trámite de Tech Provider.
- [ ] Pedir 8 permisos (`pages_show_list`, `pages_messaging`, `pages_manage_metadata`, `pages_read_engagement`, `instagram_basic`, `instagram_manage_messages`, `business_management`, `public_profile`) y 2 funciones (Human Agent y Business Asset User Profile Access), cada uno con texto y video.
- [ ] ⚠️ **Darles a los revisores una cuenta con un negocio en Pack completo.** Toda cuenta nueva arranca en Prueba y **no puede conectar canales**: si no, van a rechazar diciendo que el botón no funciona.

WhatsApp va aparte y más adelante: falta el alta autogestiva (*Embedded Signup*).

---

## 5. CI (pruebas automáticas en GitHub) y registro de errores

### CI

- Cada push a `main` y cada pull request corre solo en GitHub:
  - **API:** compila y corre todas las pruebas, más de 280.
  - **Panel:** chequea tipos, corre las pruebas y compila.
  - **Landing:** compila cuando cambia algo de ella.
- **Primer error encontrado y arreglado:** en GitHub fallaban casi todas las pruebas de la API. En las compus del equipo usan las claves guardadas localmente (*user-secrets*), y en GitHub esas claves no existen. Ahora las pruebas usan su propia clave.
- De paso, **la API ya no arranca en producción si falta la clave de cifrado.** Antes arrancaba igual y cifraba los tokens con una clave fija de desarrollo.

### Sentry (registro de errores): preparado y apagado

- **API y panel** mandan los errores a Sentry **solo cuando se carga el DSN**, la dirección del proyecto en Sentry. Sin datos personales ni el contenido de los mensajes. Cada error lleva el negocio.
- **Para activarlo:**
  1. Crear en sentry.io un proyecto *ASP.NET Core* y uno *React*.
  2. Cargar `Sentry__Dsn` en la API y `VITE_SENTRY_DSN` en Vercel. Esta última se lee al compilar: hay que volver a publicar el panel.

### Pull requests pendientes de abrir y mergear

- API: <https://github.com/Juanruizkk/chatOmnicanal-api/compare/main...ci/secretos-y-sentry>
- Panel: <https://github.com/Juanruizkk/chatOmnicanal-web/compare/main...ci/sentry>

### Exigir pull requests en GitHub (Settings → Rules → New branch ruleset)

En `chatOmnicanal-api` y `chatOmnicanal-web`:

- **Enforcement status:** Active.
- **Target:** *Include default branch*.
- **Restrict deletions:** ✅
- **Block force pushes:** ✅
- **Require a pull request before merging:** ✅, con **0 aprobaciones** (si fueran 1, nadie podría aprobarse a sí mismo).
- **Require status checks to pass:** ✅
  - En la API: **"Compilar y probar"**.
  - En el panel: **"Tipos, pruebas y build"**.
  - Aparecen recién después de que el CI corrió una vez.

En el repo principal (landing) **no** poner el chequeo como obligatorio: solo corre cuando cambia la landing, y los demás pull requests quedarían trabados.

> ⚠️ En repos privados, las reglas solo se aplican con GitHub Pro o una organización paga.
> Para que Claude pueda abrir pull requests: instalar `gh` (`winget install GitHub.cli`) y correr `gh auth login`.

### Lo siguiente en observabilidad (propuesto, no hecho)

1. Que `/health` también chequee la base y las tareas en segundo plano, y un monitoreo externo que avise si se cae.
2. **Alertas del negocio**, las más importantes:
   - mensajes que entran y no reciben respuesta en N minutos,
   - token de Meta vencido (avisarle al dueño del negocio),
   - tareas fallidas,
   - errores del modelo de IA.
3. **CD** (publicación automática) junto con la VPS: al mergear se publica, corre una prueba de humo y, si falla, vuelve a la versión anterior.

---

## 6. Otros pendientes chicos

- El asistente de alta no le aclara a quien está en prueba que no puede conectar canales.
- El registro de auditoría muestra "PlanUpdated" con el nombre interno.
- Un negocio cancelado ve el aviso de "suspendido".
- En la prueba, las cargas de documentos no tienen tope.
- Reforzar la regla de "no inventar" productos ni precios en el bot, y hacer una ronda de pruebas con Messenger e Instagram reales.
- Que alguien revise los textos legales (términos y privacidad).

## 7. Aviso sobre el trabajo en paralelo

Durante la sesión, varias herramientas levantaban y cortaban la API en la misma compu: dos sesiones de Claude y Antigravity. Eso provoca caídas sin error y choques en las tareas en segundo plano. **Conviene que una sola herramienta se encargue de levantar la API.**
