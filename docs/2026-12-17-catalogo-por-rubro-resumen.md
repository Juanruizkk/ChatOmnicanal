# Catálogo por rubro: qué se hizo en los 6 pasos

17 de diciembre de 2026

## De dónde partimos

El catálogo estaba pensado solo para concesionarias: la ficha de un producto tenía marca, modelo, año y kilómetros, y estaba escrita dos veces (una en el servidor, otra en el panel), que además ya no coincidían. Una inmobiliaria o un negocio cualquiera no podía cargar sus productos de forma útil, y no había fotos.

El objetivo fue que el catálogo sirva para cualquier rubro, con fotos, y que el bot pueda buscar por características y mandar las fotos al cliente.

## Lo que decidiste vos

- **Plantillas nuestras por rubro**: los casilleros de la ficha los definimos nosotros, no el dueño del negocio. Hay tres: autos, inmuebles y general. Ropa queda para más adelante.
- **Las plantillas viven en el servidor**, como archivos de datos. El panel se las pide a la API, así hay una sola versión.
- **Si un negocio necesita algo distinto**, se le arma una plantilla propia desde el superadmin, sin programar.
- **Cada negocio elige cuándo manda fotos el bot**: solo si se las piden, o también cuando el cliente pregunta por un producto puntual.
- **Cada negocio elige cómo se presenta el bot**: "Soy Nacho, el asistente de..." o "Soy Nacho, de...". En los dos casos, si el cliente pregunta si habla con un bot, dice la verdad.
- **Las fotos se guardan en Cloudflare R2** en producción. Mientras no esté la cuenta, se guardan en una carpeta de la compu.

## Paso 1: las plantillas

Una plantilla dice qué casilleros tiene la ficha de un rubro:

- **Autos**: marca, modelo, año, kilómetros, caja, combustible, color, etc.
- **Inmuebles**: operación (venta, alquiler, temporario), tipo, barrio, dirección, ambientes, dormitorios, metros, expensas, si acepta mascotas, comodidades, etc.
- **General**: nombre, categoría y descripción, para cualquier otro negocio.

Para cada casillero, la plantilla dice:

- de qué tipo es: texto, número, una opción de una lista, varias opciones o sí/no;
- cómo lo llama la gente ("depto" es "departamento");
- si sirve para buscar.

Cada producto se guarda en la base como una ficha con tres partes: los valores de los casilleros, el precio (moneda, valor, precio anterior si está rebajado, o "a consultar") y el estado (disponible, reservado o vendido). Todo queda por negocio, como el resto de los datos.

Los 120 autos que ya estaban cargados pasaron solos al formato nuevo.

## Paso 2: el buscador

Antes, el bot encontraba productos solo por parecido de texto: entendía "¿tienen Corolla?", pero no "deptos de 2 ambientes hasta 600 mil".

Ahora hay un buscador que lee la plantilla del negocio y entiende, sin gastar consultas de inteligencia artificial:

- **Números con rango**: "hasta 600 mil", "2 ambientes", "más de 100 m²", "menos de 60 mil km".
- **Opciones**: "en alquiler", "casa", "automática".
- **Sí o no**: "con cochera", "que acepte mascotas", "sin cochera".
- **Listas**: "con pileta y parrilla".
- **Orden**: "el más barato", "el más nuevo", "el más grande".
- **Seguimiento**: "¿y el más barato?" sigue hablando de lo que se preguntó antes.
- **Lo que no es una búsqueda**: un número de teléfono, una oferta ("te doy 60 mil") o lo que quiere financiar no se toman como precio.

Si no hay nada que cumpla todo, va aflojando las condiciones y ofrece "lo más parecido". Lo reservado o vendido solo aparece si el cliente pregunta por esa propiedad en particular, y siempre marcado como no disponible.

La moneda se adivina mirando los precios del catálogo: en una inmobiliaria que alquila en pesos, "hasta 600 mil" son pesos.

## Paso 3: las fotos

- Hasta **10 fotos por producto**. La primera es la principal y se pueden reordenar.
- Cada foto puede pesar hasta **10 MB**. Al subirla, el servidor:
  - la achica a 1600 píxeles;
  - la gira si se sacó de costado;
  - la pasa a JPG, que aceptan todos los canales;
  - **le borra los datos ocultos**, como la ubicación GPS. En una inmobiliaria esto importa, porque una foto puede revelar dónde está la casa.
- Si alguien sube una foto de iPhone en formato HEIC, el panel le explica cómo convertirla.
- Si se borra un producto, se borran sus fotos.
- La conexión con Cloudflare R2 está programada y la probé con un simulador de R2. Para usarla de verdad falta la cuenta.

## Paso 4: el bot manda fotos y cómo se presenta

**Fotos:**

- Si el cliente pide fotos de un producto, el bot manda hasta 3. Si dice "una foto", manda una.
- Si se venía hablando de 2 o 3 productos, manda la principal de cada uno. Si son más, pregunta de cuál.
- Para saber de qué producto habla el cliente, mira, en este orden: el mensaje actual, lo que el bot nombró en su última respuesta y lo que el cliente preguntó antes.
- Si el negocio eligió "también al preguntar por un producto", manda la foto principal una sola vez por charla.
- Si el producto no tiene fotos, lo dice y pasa la charla a una persona para que las mande.
- Las fotos las manda el sistema, no la inteligencia artificial: así no puede prometer fotos que no existen.

**Otras reglas que se sumaron:**

- Si le preguntan "¿sos un bot?", contesta la verdad siempre, con una respuesta fija. Si alguna vez el modelo escribiera que es una persona, esa respuesta se reemplaza.
- Si el cliente deja su teléfono o su mail, el bot contesta lo que pueda y pasa la charla a una persona.
- "Para 4 personas" ya no se confunde con "quiero hablar con una persona".

## Paso 5: las pantallas

Del panel del cliente se hicieron maquetas y elegiste:

- **Carga de fotos tipo mosaico (A)**: la foto principal grande y las demás alrededor. Se arrastran para ordenar. Se ve el avance de cada una y un error claro si alguna falla. En el celular se puede sacar con la cámara o elegir de la galería.
- **Tarjeta tipo vidriera (B)**, en computadora, tablet y celular: foto principal arriba, nombre y precio bien visibles, y los datos más importantes del rubro.

El formulario de cada producto se arma solo a partir de la plantilla del negocio: una concesionaria ve marca y kilómetros, y una inmobiliaria ve ambientes y expensas. En el superadmin se elige la plantilla de cada negocio.

## Paso 6: la inmobiliaria de ejemplo

Para probar que el catálogo no quedó pensado solo para autos, armé un negocio inventado: **Mirador Propiedades**, una inmobiliaria de Córdoba con una bot llamada Sofía. Tiene:

- 20 propiedades: departamentos, casas, PH, un local, una oficina, un terreno y una cochera, en venta, alquiler y temporario;
- 14 preguntas frecuentes;
- 41 preguntas de prueba y 3 conversaciones.

Algunos casos son difíciles a propósito: propiedades reservadas y vendidas, precios en pesos y en dólares, una rebajada y un temporario que se cobra por noche.

**Resultado:** el bot contestó bien los datos de cada propiedad (precio, expensas, mascotas, si sigue disponible). La evaluación encontró 7 problemas, que arreglé:

1. La gente nombra las propiedades por la calle ("el depto de Obispo Trejo") y el buscador no lo entendía. Ahora sí, y también sirve para pedir fotos de una propiedad por su dirección.
2. "Casa en venta con pileta": el bot decía que no había ninguna disponible, aunque había una. Ahora ve las comodidades de cada propiedad.
3. "La cochera de Nueva Córdoba" se confundía con "depto con cochera".
4. "Nueva cba" no se entendía como Nueva Córdoba.
5. Las expensas se podían confundir con el precio.
6. El bot saludaba y preguntaba "¿comprar o alquilar?" en cada respuesta.
7. El modelo nuevo escribía espacios invisibles raros, que en algunos teléfonos se ven como cuadraditos.

Después de los arreglos, volví a correr las preguntas afectadas con el bot y salieron todas bien.

**Algo que apareció en el camino:** Groq dejó de ofrecer el modelo que usábamos (Llama 3.3). Ahora usamos gpt-oss-120b, también gratis, con el mismo límite de 100 consultas por día.

El detalle de la inmobiliaria y sus resultados está en `apps/api/datasets/mirador-propiedades/LEEME.md`.

## Dónde está el código

| Parte | Repositorio | Rama |
|---|---|---|
| Servidor (plantillas, buscador, fotos, bot, inmobiliaria) | `apps/api` | `instagram-audio-fotos` |
| Panel (pantallas de catálogo y fotos) | `apps/web` | `volver-al-bot` |
| Diseño y planes de cada paso | repo principal | `diseno-catalogo-por-rubro` |

Todo está subido a GitHub. Falta juntar estas ramas con `main`.

## Lo que falta y depende de vos

- **Cuenta de Cloudflare R2** para guardar las fotos en producción. Mientras tanto se guardan en la compu y se ven por el túnel.
- **OpenRouter**, cuando tu jefe lo apruebe: con Groq gratis tenemos solo 100 consultas por día.
- **Juntar las ramas con `main`.**
- **Probar la carga de fotos desde el panel con tu usuario.** Las pantallas las revisé en modo demostración, pero la subida real necesita iniciar sesión.
