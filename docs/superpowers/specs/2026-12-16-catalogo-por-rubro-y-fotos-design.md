# Catálogo por rubro, con fotos

*16 de diciembre de 2026. Estado: diseño aprobado en la charla, falta revisar este documento.*

## Para qué

Hoy el catálogo con ficha sirve solo para concesionarias: los casilleros de un auto (marca, modelo, km, caja) están programados a mano en el panel y en el servidor, y el buscador por precio y características que sumamos el 16/12 solo entiende autos.

Queremos que **cualquier rubro** tenga su ficha, sus fotos y su búsqueda, sin programar cada rubro de nuevo. Además, que el bot **mande fotos** del catálogo por Instagram, Messenger y WhatsApp.

## Alcance

**Entra:**

- Plantillas de ficha por rubro, descritas como datos: **autos**, **inmuebles** y **general**.
- Plantilla propia para un negocio puntual, asignada desde el superadmin.
- Fotos por producto (hasta 10), guardadas en Cloudflare R2.
- Buscador por campos que funciona con cualquier plantilla.
- Envío de fotos por el bot, con una opción por negocio de cuándo mandarlas.
- Opción por negocio de cómo se presenta el bot.
- Una inmobiliaria de ejemplo para medir el rubro, como Córdoba Motors para autos.

**No entra (por ahora):**

- Plantilla de ropa (talles, colores, stock por combinación). Se suma después como otra plantilla.
- Que el negocio cree sus propios casilleros desde el panel.
- Stock conectado a sistemas externos (Mercado Libre, sistemas de gestión).
- Fotos que manda el cliente final: siguen llegando como hoy, con el aviso "[El cliente envió una imagen]".

## Decisiones

| Tema | Decisión | Por qué |
|---|---|---|
| Quién define los casilleros | Plantillas nuestras por rubro | Es lo más simple para el dueño de una pyme, y el bot sabe qué significa cada casillero. |
| Dónde viven las plantillas | En el servidor, como archivos de datos; el panel las pide a la API | Hay una sola fuente: hoy la ficha de autos está escrita dos veces y ya quedaron distintas. |
| Un negocio necesita algo distinto | Se le arma una plantilla propia (copia con casilleros de más) | Se resuelve sin programar. Si necesita otro comportamiento, es un agregado aparte, solo para ese negocio. |
| Cuándo manda fotos el bot | Lo elige cada negocio: "solo si las piden" o "también al preguntar por un producto puntual" | Lo segundo vende más en algunos rubros pero puede resultar invasivo. De fábrica: solo si las piden. |
| Dónde se guardan las fotos | Cloudflare R2 en producción, carpeta local en desarrollo | R2 da 10 GB gratis y no cobra las descargas. |
| Cómo se presenta el bot | Lo elige cada negocio: "como asistente virtual" o "solo con su nombre" | Si le preguntan directamente si es un bot, siempre dice la verdad. |

## 1. Plantillas

### Qué describe una plantilla

Cada plantilla tiene una clave (`autos`, `inmuebles`, `general`, o una propia como `inmuebles-perez`), un nombre visible y su lista de casilleros. De cada casillero dice:

- **clave y etiqueta**: `ambientes`, "Ambientes";
- **tipo**: texto, número, una opción, varias opciones, o sí/no;
- **opciones**, si es de lista: Venta, Alquiler, Alquiler temporario;
- **unidad**, si tiene: km, m², años;
- **grupo**, para ordenar el formulario: "Datos principales", "Características", "Comodidades";
- **si sirve para buscar** (`filtra`);
- **si identifica al producto** (`nombra`): marca y modelo en autos, tipo y barrio en inmuebles. El buscador los usa como nombres, y para saber de qué producto se viene hablando;
- **cómo lo nombra la gente**: "dormitorios, habitaciones, cuartos"; "ambientes, amb".

Además, la plantilla dice:

- **cómo se arma el nombre del producto**, por ejemplo `{marca} {modelo} {version} {anio}` o `{tipo} {ambientes} amb. en {barrio}`;
- **los estados posibles** y cómo se llaman: en inmuebles, "vendido" se muestra como "vendido o alquilado";
- **palabras especiales del rubro** para el buscador: en autos, "0 km" corresponde a condición 0 km y "4x4" a tracción 4x4 o AWD.

### Casilleros comunes a todas

- **Precio**: moneda (USD o ARS), valor, precio anterior si bajó, y "a consultar".
- **Estado**: disponible, reservado o vendido.

### Autos

La ficha de hoy, pasada al formato nuevo: marca, modelo, versión, condición (usado o 0 km), año, kilometraje, color, transmisión, motor, combustible, tracción, segmento, consumo, puertas, pasajeros y equipamiento (confort, tecnología y seguridad, como listas de opciones).

Identifican al producto: marca y modelo.

### Inmuebles

| Casillero | Tipo | Filtra | Identifica |
|---|---|---|---|
| Operación | opción: venta, alquiler, alquiler temporario | sí | |
| Tipo | opción: departamento, casa, PH, local, oficina, terreno, cochera | sí | sí |
| Barrio | texto | sí | sí |
| Dirección | texto | no | |
| Ambientes | número | sí | |
| Dormitorios | número | sí | |
| Baños | número | sí | |
| m² cubiertos | número (m²) | sí | |
| m² totales | número (m²) | sí | |
| Antigüedad | número (años) | sí | |
| Cochera | sí/no | sí | |
| Apto crédito | sí/no | sí | |
| Acepta mascotas | sí/no | sí | |
| Expensas | número (ARS) | sí | |
| Comodidades | varias opciones: pileta, parrilla, balcón, terraza, seguridad, gimnasio, laundry | sí | |

En alquiler, el precio es el valor mensual. La plantilla lo aclara en el texto que lee el bot.

### General

Nombre, descripción y precio, sin casilleros extra. Es la plantilla de cualquier rubro que no tenga una propia. Tiene fotos igual que las demás.

### Asignación

- El rubro que el negocio elige en el alta define su plantilla, y se guarda en el negocio. Ya no se adivina por el texto del rubro.
- Desde el superadmin se puede cambiar o asignar una plantilla propia.
- Cada producto guarda con qué plantilla se cargó. Si el negocio cambia de plantilla, sus productos viejos se siguen leyendo bien.
- Crear una plantilla propia es tarea del equipo: se agrega un archivo y se publica una versión.

### Dónde viven

Archivos JSON dentro de la API (`ChatOmnicanal.Application/Catalog/Plantillas/`). La API los publica en `GET /api/catalog/template`, que devuelve la plantilla del negocio que pregunta. El panel arma el formulario con esa respuesta.

## 2. Datos y fotos

Todo lo del negocio se guarda en la base, con el negocio al que pertenece, como el resto del sistema. Lo compartido entre negocios son solo las plantillas.

### Cambios en la base

- **`tenants`**: columna `CatalogTemplate` con la clave de la plantilla del negocio.
- **`catalog_items`**: columna `TemplateKey`. El JSON de `Attributes` pasa a tener siempre la misma forma: `{ valores: { casillero: valor }, precio: {...}, estado }`.
- **`catalog_item_images`** (nueva): negocio, producto, clave del archivo, ancho, alto, peso y orden. La de orden 0 es la principal.
- **`messages`**: columna `MediaUrl`, para los mensajes del bot que son fotos.
- **`bot_personas`**: columnas `PhotoMode` (`pedido` o `producto`) y `PresentAs` (`asistente` o `nombre`).

### Paso de los autos al formato nuevo

Un cambio automático de la base reacomoda los autos existentes: marca, modelo, características y equipamiento pasan a `valores`, y el precio y el estado quedan donde están. A los negocios cuyo rubro hoy se reconoce como autos se les asigna la plantilla `autos`; al resto, `general`. Lo mismo hace el cargador del dataset de Córdoba Motors.

### Fotos

- Hasta **10 por producto**; la primera es la principal. Se reordenan y se borran.
- Peso máximo al subir: **10 MB** por foto.
- Al subirla, el servidor:
  - la achica a 1600 píxeles del lado más largo;
  - la pasa a JPG, que Instagram, Messenger y WhatsApp aceptan;
  - la gira según cómo se sacó;
  - **le borra los datos ocultos**, entre ellos la ubicación GPS. En una inmobiliaria esto importa: una foto tomada adentro de una casa puede revelar dónde está.
- Formatos aceptados: JPG, PNG y WebP. Desde el iPhone las fotos llegan en JPG, porque el teléfono las convierte solo. Si alguien sube un HEIC desde Windows, el panel avisa que hay que convertirlo.
- Clave de cada archivo: `{negocio}/catalogo/{producto}/{texto al azar}.jpg`. La dirección es pública, porque Meta y WhatsApp la descargan, pero no se puede adivinar.
- Si se borra un producto o una foto, se borra también el archivo.

### Almacenamiento

Una interfaz `IFileStorage` con dos versiones, que se elige por configuración:

| Configuración | Desarrollo | Producción |
|---|---|---|
| `Storage:Provider` | `local` | `r2` |
| `Storage:PublicBaseUrl` | la dirección del túnel | el dominio público del bucket, por ejemplo `https://media.pentabot.site` |
| `Storage:LocalPath` | `storage` (fuera de git) | — |
| `Storage:R2:AccountId`, `AccessKeyId`, `SecretAccessKey`, `Bucket` | — | los de Cloudflare; las dos claves son secretas |

En desarrollo, la API sirve las fotos en `/api/media/...`, que ya pasa por el túnel.

## 3. El bot

### Lo que sabe de cada producto

El texto de cada producto para la memoria del bot se arma con la plantilla: el nombre, cada casillero con su etiqueta y unidad, el precio y el estado. Por ejemplo: "Departamento 2 amb. en Nueva Córdoba. Alquiler. 2 ambientes, 1 dormitorio, 1 baño, 48 m² cubiertos. Expensas ARS 85.000. Acepta mascotas. Precio: ARS 520.000 por mes. Disponible."

### Buscador por campos

El buscador del 16/12 (`CatalogQueryParser` y `CatalogMatcher`) se generaliza para leer la plantilla del negocio:

- **Números con rango**, en cualquier casillero numérico que filtre: "hasta 600 mil", "2 ambientes", "más de 50 m²", "menos de 60 mil km". La unidad o el nombre del casillero dicen a cuál se refiere el número.
- **Opciones**: "en alquiler", "casa", "automática".
- **Sí/no**: "con cochera", "que acepte mascotas".
- **Nombres**: los valores de los casilleros que identifican, tomados de los productos cargados (marcas y modelos; tipos y barrios).
- **Orden**: "el más barato", "el más nuevo", "el de menos km", "el más grande".
- **Seguimiento**: si el mensaje no nombra un producto, se usa el de los mensajes anteriores del cliente.
- **Lo que no es una búsqueda**: teléfonos, ofertas, permutas y montos de financiación se siguen ignorando.

Se mantiene lo que ya funciona: lista completa si cumplen pocos, "hay más, ¿cómo afinamos?" si cumplen muchos, y "lo más parecido" si no cumple ninguno.

### Fotos

- **Cuándo**:
  - si el cliente las pide ("¿tenés fotos?", "mandame imágenes", "¿cómo es por dentro?");
  - y, si el negocio eligió "también al preguntar por un producto", cuando la búsqueda da un solo producto. En ese caso se manda solo la foto principal, y una sola vez por producto en cada charla.
- **De qué producto**: el que nombra el mensaje o, si no nombra ninguno, el de la charla.
- **Cuántas**:
  - si es un producto, hasta 3 fotos;
  - si son 2 o 3, la principal de cada uno;
  - si son más, el bot pregunta de cuál quiere.
- **Orden**: primero el texto del bot, después las fotos. Las manda el sistema, no el modelo. Las instrucciones le avisan al bot qué fotos van a salir, para que el texto acompañe ("Te mando las fotos del Corolla 2021").
- **Si no hay fotos cargadas**: lo dice y pasa la charla a una persona, para que se las mande.
- **Canales**:
  - Instagram y Messenger: adjunto de tipo imagen con la dirección pública;
  - WhatsApp: mensaje de tipo imagen con la dirección;
  - simulador: la respuesta trae las direcciones y el panel las muestra.

### Cómo se presenta

- **Como asistente virtual** (de fábrica): "Hola, soy Nacho, el asistente de Córdoba Motors".
- **Solo con su nombre**: "Hola, soy Nacho, de Córdoba Motors". No menciona que es automático.
- **En las dos**, si el cliente pregunta directamente si es un bot o una persona, contesta la verdad y ofrece pasarlo con alguien del equipo. Nunca dice que es una persona.

Motivo: las reglas de Meta para Messenger e Instagram exigen avisar que es automático donde la ley lo pide, y recomiendan no hacer pasar un bot por una persona. En Argentina no encontramos una ley vigente que obligue a avisar, pero hay proyectos en el Congreso.

## 4. El panel

- **Catálogo**:
  - el formulario se arma desde la plantilla, con el estilo del rediseño;
  - vista en tarjetas con la foto principal, o en lista, para todos los rubros.
- **Fotos de cada producto**:
  - zona para arrastrar o elegir varias; en el celular abre la cámara o la galería;
  - miniaturas que se ordenan arrastrando, con la principal marcada;
  - avance de cada subida y avisos: "es muy pesada (máximo 10 MB)", "ese formato no se puede subir", "ya tiene 10 fotos".
  - Antes de subir, el panel achica la foto, para ahorrar datos en el celular. El servidor la procesa igual.
- **Cómo habla Nacho**: dos opciones nuevas, "Mandar fotos" y "Cómo se presenta". La sección "Entre Nacho y vos" explica la de fotos.
- **Alta del negocio**: el rubro define la plantilla, y el paso del catálogo usa su formulario.
- **Superadmin**: en la ficha de cada negocio, un selector de plantilla.
- **Conversaciones y simulador**: las fotos se ven dentro de la charla y se agrandan al tocarlas.

Antes de programar las pantallas se muestran maquetas en imágenes para elegir, sobre todo la carga de fotos y la tarjeta con foto.

## 5. Errores

- **Una foto falla al subir**: se avisa cuál, y las demás se suben igual.
- **Meta o WhatsApp no aceptan una foto**: el texto del bot ya salió. La foto queda como "no enviada" en la charla y se registra en Sentry.
- **El producto se borró mientras se mandaban sus fotos**: esas fotos se saltean.
- **R2 caído o mal configurado**: el panel avisa al subir, y el bot contesta sin fotos.
- **Fuera de las 24 horas de Meta**: el bot no contesta, así que tampoco manda fotos.

## 6. Pruebas y medición

- **Plantillas**: cada una arma bien el formulario, el nombre del producto y el texto para el bot. Los autos pasados al formato nuevo dan un texto con la misma información que antes (la redacción cambia, porque ahora se arma igual para todos los rubros).
- **Buscador**: los casos de autos de hoy, más casos de inmuebles ("2 ambientes en alquiler hasta 600 mil", "casa con cochera en Villa Belgrano", "que acepte mascotas").
- **Fotos**: que se achiquen, se giren bien y pierdan la ubicación GPS; que se respete el límite de 10; que un negocio no pueda ver la lista, subir ni borrar fotos de otro.
- **Bot**: cuándo manda fotos con cada opción, qué hace si no hay, y que nunca diga que es una persona.
- **Envío**: el cuerpo de los mensajes de imagen para Instagram, Messenger y WhatsApp.
- **Evaluación**:
  - se vuelve a correr la de Córdoba Motors, que no tiene que bajar del 23 de 24 del 16/12;
  - se arma una inmobiliaria de ejemplo con 20 propiedades y unas 40 preguntas, con el mismo formato de dataset.

## 7. Orden de trabajo

1. Plantillas en el servidor, cambio de base y paso de los autos al formato nuevo.
2. Buscador y texto del bot generalizados, y nueva corrida de la evaluación de Córdoba Motors.
3. Almacenamiento y fotos en el servidor: subir, procesar, ordenar y borrar. Ya está empezado en la rama `instagram-audio-fotos` de la API, sin guardar.
4. Envío de fotos por el bot en los tres canales y el simulador, y la opción "Cómo se presenta".
5. Maquetas del panel en imágenes, y después las pantallas.
6. Dataset de la inmobiliaria y su evaluación.

## Lo que hace falta de afuera

- **Cuenta de Cloudflare con R2**:
  - un bucket;
  - acceso público con un dominio (`media.pentabot.site` o el subdominio `r2.dev`);
  - una clave de API con permiso de lectura y escritura sobre ese bucket.
  - Las claves se cargan en los user-secrets de la API, nunca en el código ni en el chat.
- Mientras tanto, todo funciona con la carpeta local y el túnel.
