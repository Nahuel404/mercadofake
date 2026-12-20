# Prueba de viabilidad: obtención de datos de Mercado Libre

Fecha: 19/12/2026. Se revisó la documentación oficial vigente en developers.mercadolibre.com.ar antes de implementar.

## Conclusiones

1. **Todas las lecturas requieren autenticación.** La documentación actual muestra cada recurso de lectura (`/items/{id}`, `/products/{id}`, `/users/{id}`, `/sites/{site}/search`) con el encabezado `Authorization: Bearer $ACCESS_TOKEN`. No se asume que exista acceso público anónimo, aunque históricamente lo hubo.
2. **OAuth 2.0 (Authorization Code + refresh token).** El access token dura 6 horas. El refresh token se rota en cada renovación, así que el backend guarda el último en Cloudflare KV.
3. **Búsqueda restringida y en migración.** La búsqueda por vendedor (`/sites/$SITE_ID/search?seller_id=`) se reemplaza por `/users/$USER_ID/items/search`, que solo funciona para la cuenta dueña del token. La búsqueda libre de publicaciones no es una fuente confiable para una app de terceros, así que **no se usa**.
4. **Multiget en migración.** `/items?ids=` se reemplaza por `/items/bulk?ids=` a partir de octubre de 2026. MercadoFake no usa multiget.
5. **Comparación de precios.** La fuente más sólida y equivalente son las ofertas de otros vendedores en el **mismo producto de catálogo** (`/products/{product_id}/items`): mismo modelo, capacidad y variante por definición. Las publicaciones sin producto de catálogo quedan sin comparación de precios (se informa, no se estima).
6. **CORS.** La API no se puede consumir desde el navegador con credenciales sin exponerlas: se requiere el backend (Cloudflare Worker).
7. **Enlaces cortos (`meli.la`).** Se resuelven en el backend siguiendo manualmente cada redirección y validando que el destino sea `mercadolibre.com.ar`. Si el enlace corto responde con una página intermedia o un bloqueo, se informa y se pide la URL completa.
8. **Sin evasión.** No se hace scraping de HTML, no se rotan IPs, no se evaden CAPTCHAs ni mecanismos antibots. Si la API niega el acceso (401/403), se informa al usuario y se ofrece el modo manual.

## Endpoints usados

| Endpoint | Uso |
|---|---|
| `GET /items/{item_id}` | Publicación (oferta exacta del enlace) |
| `GET /items/{item_id}/description` | Descripción en texto plano |
| `GET /users/{seller_id}` | Reputación, métricas, antigüedad y estado del vendedor |
| `GET /categories/{category_id}` | Nombre de la categoría |
| `GET /products/{product_id}` | Ficha del catálogo (atributos marcados como `catalog`) |
| `GET /products/{product_id}/items` | Ofertas del mismo producto (selección de oferta y precios) |
| `POST /oauth/token` | Renovación del access token |

## Riesgos conocidos

- Mercado Libre puede restringir más endpoints o exigir certificación de la aplicación. El adaptador lo detecta (401/403 → `ACCESS_DENIED`) y la UI ofrece el análisis manual.
- Las tasas de reclamos y cancelaciones de `/users/{id}` dependen del período que informa Mercado Libre (`metrics.*.period`).
- Desde el entorno donde se desarrolló este proyecto no se pudo llegar a `api.mercadolibre.com` (red restringida), así que la integración se validó con respuestas que siguen la forma documentada, no contra la API en vivo. **La primera validación real se hace al configurar las credenciales** (ver README → Puesta en marcha).
