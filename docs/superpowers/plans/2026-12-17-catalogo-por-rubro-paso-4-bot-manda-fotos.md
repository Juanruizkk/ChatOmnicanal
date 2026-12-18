# Catálogo por rubro — Paso 4: el bot manda fotos y cómo se presenta

**Objetivo:** que el bot mande fotos del catálogo por Instagram, Messenger, WhatsApp y el simulador; que sepa de qué producto se viene hablando; y que cada negocio elija cuándo manda fotos y cómo se presenta el bot.

**Spec:** `docs/superpowers/specs/2026-12-16-catalogo-por-rubro-y-fotos-design.md`, secciones 3 y 5.

## Decisiones

- **Quién decide las fotos:** el código, no el modelo. El modelo solo recibe un aviso de qué fotos van a salir, para que el texto acompañe.
- **Producto del que se habla** (`ICatalogSearchService.FocusAsync`), en este orden:
  1. el que nombra el mensaje;
  2. el que nombró el bot en su última respuesta, si son de 1 a 3;
  3. el que buscó el cliente antes: si pidió "el más nuevo", el primero; si no, hasta 3.
  Con más de 3 no se adivina: se pregunta. Los productos sin ficha (plantilla general) se buscan por las palabras de su nombre.
- **Preguntas de seguimiento** ("¿y cuánto consume?"): si el mensaje no trae filtros, la ficha completa de ese producto va en las instrucciones.
- **Fotos pedidas:** 1 producto, hasta 3 fotos; 2 o 3 productos, la principal de cada uno; más, se pregunta de cuál. Sin fotos cargadas, se avisa y pasa a una persona.
- **Modo "producto":** si la búsqueda da un solo producto, va su foto principal, una vez por producto en cada charla.
- **Mensajes:** `messages.MediaKey` guarda la clave del archivo. Las fotos no entran en el historial que lee el modelo, para que no las imite.
- **¿Sos un bot?:** se contesta por código, sin modelo, siempre con la verdad. Si el modelo dijera que es una persona, la respuesta se reemplaza.
- **"Persona" como palabra suelta** ya no deriva: "un depto para 4 personas" no es pedir una persona.

## Tareas

- [ ] 1. Producto del que se habla y pedido de fotos, con tests de autos, inmuebles y general.
- [ ] 2. Opciones `PhotoMode` y `PresentAs`, `MediaKey` y cambio de base.
- [ ] 3. Motor del bot: aviso al modelo, fotos en la respuesta, ficha de seguimiento, presentación e identidad.
- [ ] 4. Envío por Meta y WhatsApp y guardado en la charla.
- [ ] 5. Panel: fotos en la charla y en el simulador, y las dos opciones en "Cómo habla Nacho".
- [ ] 6. Fotos de prueba en Córdoba Motors y prueba con el bot real.
