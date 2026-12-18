# Catálogo por rubro — Paso 5: pantallas

**Objetivo:** que el panel arme el catálogo desde la plantilla del negocio (autos, inmuebles o general), con la carga de fotos elegida y la tarjeta con foto, y que el superadmin pueda cambiar la plantilla de un negocio.

**Decisión del usuario (17/12/2026), sobre las maquetas de `apps/web/.impeccable/mocks/decision/`:**
- **Carga de fotos: A, mosaico.** La principal grande y las demás alrededor. Se ordenan arrastrando en la compu; en el celular, al tocar una foto aparece "Hacer principal / Mover antes / Mover después / Borrar".
- **Tarjeta: B, vidriera**, en compu, tablet y celular. La foto llena la tarjeta y los datos van encima, sobre un degradé oscuro. Sin fotos, la parte de arriba invita a agregar la primera.
- La vista en lista (el otro botón de vista) queda como filas con miniatura.

## Piezas

- **API:** `GET /api/admin/catalog-templates` (lista) y `CatalogTemplate` editable en la ficha del negocio del superadmin.
- **Panel:**
  - `useCatalogTemplate` (lee `GET /api/catalog/template`);
  - `TemplateCatalog`: un solo catálogo para todos los rubros, con buscador, estados, vista tarjetas o lista y paginado; reemplaza a `AutoCatalog` y `GeneralCatalog`. La plantilla general conserva "Pegar una lista";
  - `TemplateForm`: el formulario armado desde los casilleros, por grupo. Texto es un campo; número, un campo numérico con su unidad; opción, botones si son hasta 3 y lista si son más; varias opciones, botones con "agregar otra"; sí/no, tres botones (sí, no, sin dato). Además precio, estado y notas para el bot;
  - `PhotoMosaic`: fotos del producto. Se achican en el navegador antes de subir; se suben de a una mostrando el avance; errores por archivo; arrastrar para ordenar; menú al tocar. En un producto nuevo, las fotos quedan esperando y se suben al guardar;
  - `VitrineCard` y la fila con miniatura;
  - el asistente de alta usa `TemplateCatalog`;
  - selector de plantilla en la ficha del negocio del superadmin.

## Tareas

- [ ] 1. API del superadmin para la plantilla, con test.
- [ ] 2. Panel: tipos, servicios y lógica pura (campos de la plantilla, resumen de la ficha, achicar fotos), con tests.
- [ ] 3. Formulario y mosaico de fotos.
- [ ] 4. Tarjeta vidriera, lista y catálogo único; asistente y página.
- [ ] 5. Selector en el superadmin.
- [ ] 6. Capturas en compu y celular contra las maquetas elegidas, y revisión de punta a punta con la API real.
