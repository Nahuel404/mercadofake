# Base de conocimiento de hardware

Archivo: `packages/hardware-database/src/gpus.ts` (versión en `HARDWARE_DB_VERSION`).

## Qué contiene

Para cada modelo desktop: nombre, alias, fabricante del chip, familia, arquitectura, variantes de memoria válidas (capacidad, tipo y bus), URL de la fuente oficial, fecha y estado de verificación. Las marcas ensambladoras están en `BOARD_PARTNERS`.

Familias: RTX 30, RTX 40, RTX 50, RX 6000, RX 7000, RX 9000, Arc A y Arc B. Las variantes laptop **no** se incluyen: el motor detecta notebooks y PCs completas y marca las reglas técnicas como “no aplica”.

## Estado de verificación

Todas las entradas arrancan como `"compiled"`: se compilaron a partir de las especificaciones de referencia publicadas por NVIDIA, AMD e Intel, pero las páginas oficiales se cargan con JavaScript y no se pudieron contrastar automáticamente una por una. Antes de considerar una entrada `"verified"`:

1. Abrí `sourceUrl` (o la página del modelo específico) en el sitio del fabricante.
2. Compará capacidades, tipo de memoria y bus con `variants`.
3. Cambiá `verification` a `"verified"` y actualizá `verifiedAt`.
4. Corré `pnpm test`.

## Agregar un modelo

Agregá una línea `[número, sufijo, [variantes]]` a la familia correspondiente. Si es una familia nueva, creala con `nvidia()`, `amd()` o `intel()`. Agregá un test en `index.test.ts` con las variantes de escritura habituales del modelo.

## Reglas de oro

- No inventar especificaciones. Si no hay fuente oficial, no se agrega.
- Las variantes de ensambladores fuera de la referencia (por ejemplo RX 6500 XT de 8 GB) se agregan con `note`.
- Un modelo que no está en la base se marca como “inexistente” solo si pertenece a una familia cubierta. Las familias anteriores (RTX 20, GTX, RX 5000) quedan como “sin verificar”.
