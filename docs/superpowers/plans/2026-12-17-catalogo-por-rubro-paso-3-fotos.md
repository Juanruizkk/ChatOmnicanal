# Catálogo por rubro — Paso 3: fotos en el servidor

**Objetivo:** subir, procesar, ordenar y borrar fotos de cualquier producto del catálogo, guardadas en una carpeta (desarrollo) o en Cloudflare R2 (producción).

**Spec:** `docs/superpowers/specs/2026-12-16-catalogo-por-rubro-y-fotos-design.md`, sección 2. **Repo:** `apps/api`, rama `instagram-audio-fotos`.

**Fuera de este paso:** mandar fotos al cliente (paso 4) y las pantallas del panel (paso 5).

## Piezas

- `Application/Storage/IFileStorage`: guardar, borrar, `PublicUrl` (la que descarga Meta) y `PanelUrl` (la que usa el panel). En desarrollo son distintas, porque ngrok muestra una página de aviso a los navegadores.
- `Infrastructure/Storage/LocalFileStorage` y `R2FileStorage`, elegidas por `Storage:Provider`.
- `Infrastructure/Storage/PhotoProcessor`: valida, gira según la cámara, achica a 1600 px y pasa a JPG. Al volver a generar la imagen se pierden los datos ocultos (GPS).
- `CatalogItemImage` y tabla `catalog_item_images` (se borra en cascada con el producto).
- `ICatalogImageService`: agregar, borrar, ordenar, y borrar los archivos de un producto eliminado.
- API:
  - `POST /api/catalog/{id}/images` (un archivo por pedido, así una foto que falla no frena a las demás);
  - `DELETE /api/catalog/{id}/images/{imageId}`;
  - `PUT /api/catalog/{id}/images/order` con la lista de ids en el orden nuevo;
  - `GET /api/media/{clave}`, público, solo con la carpeta local.
- `CatalogItemDto` suma `Images`.

## Reglas

- Máximo 10 fotos por producto y 10 MB por archivo. JPG, PNG o WebP; el tipo se mira en el contenido, no en el nombre.
- Más de 60 megapíxeles se rechaza sin abrirla entera (un archivo chico puede ocupar gigas al abrirse).
- Orden al guardar: primero el archivo y después la fila; si la fila falla, se borra el archivo. Al borrar: primero la fila y después el archivo; si el archivo no se puede borrar, queda registrado.
- Todo se busca por negocio: un negocio no puede ver, subir, ordenar ni borrar fotos de otro.

## Tareas

- [ ] 1. Almacenamiento: `AWSSDK.S3` 3.7, carpeta local, `PanelUrl`. Tests de rutas que intentan salir de la carpeta.
- [ ] 2. Procesado de fotos, con tests de tamaño, giro, GPS borrado, transparencia y archivos inválidos.
- [ ] 3. Tabla, servicio y direcciones de la API, con tests de integración (límite, orden, borrado, otro negocio).
- [ ] 4. Probar el cliente de R2 contra un servidor compatible local (MinIO) y probar la subida real en la API.
