<p align="center">
  <img src="apps/web/public/logo-horizontal.svg" alt="MercadoFake" width="360">
</p>

<p align="center"><strong>¿Es segura esta publicación?</strong><br>
Índice de riesgo explicable para publicaciones de placas de video en Mercado Libre Argentina.</p>

<p align="center">
  <a href="https://nahuel404.github.io/mercadofake/">Sitio</a> ·
  <a href="https://nahuel404.github.io/mercadofake/metodologia/">Metodología</a> ·
  <a href="docs/viabilidad.md">Viabilidad técnica</a>
</p>

> **MercadoFake es un proyecto independiente de código abierto. No está afiliado, patrocinado ni respaldado por Mercado Libre. Los resultados constituyen estimaciones de riesgo y no determinan la existencia de fraude.**

## Qué hace

Pegás el enlace de una publicación y obtenés:

- **Índice de riesgo (0–100%)**, heurístico y explicable regla por regla.
- **Cobertura del análisis (0–100%)**: cuánto de lo aplicable se pudo verificar. Si es menor a 40% se muestra “Información insuficiente” en lugar de un número.
- Evidencia concreta de cada alerta (*publicado / esperado / fuente*) y el desglose de cada punto del cálculo.
- Exportación a PDF y JSON, historial local con comparación, y un modo de **análisis manual** cuando la consulta automática no es posible.

Se analiza siempre **la oferta del vendedor del enlace** (`wid`, `item_id`, `pdp_filters`), no la oferta predeterminada del catálogo. Si el enlace no identifica una oferta, se pide elegirla.

## Arquitectura

```
mercadofake/
├── apps/
│   ├── web/                    Astro (estático) + React + Tailwind → GitHub Pages
│   └── api/                    Cloudflare Worker (TypeScript) → API oficial de Mercado Libre
├── packages/
│   ├── shared-types/           Tipos compartidos (datos, reglas, eventos de progreso)
│   ├── url-parser/             Validación (allowlist) y extracción de identificadores
│   ├── hardware-database/      Especificaciones oficiales de GPUs + normalización de texto
│   ├── risk-engine/            Motor de reglas independiente de la UI y del proveedor
│   └── marketplace-adapters/   Adaptador de Mercado Libre y modo manual
├── tests/e2e/                  Playwright
└── docs/                       Viabilidad, base de hardware
```

Flujo: el navegador envía la URL al Worker → el Worker valida, consulta la API oficial con OAuth y **transmite el progreso real** (NDJSON) → el navegador ejecuta el motor de reglas sobre los datos normalizados y muestra el resultado. El motor no depende de la interfaz ni del marketplace: para sumar otro marketplace se escribe un adaptador que produzca un `ListingBundle`, y para otra categoría, reglas y una base de conocimiento nuevas.

## Desarrollo

Requisitos: Node 20+ y pnpm 10.

```bash
pnpm install
pnpm test                 # Vitest: unitarios + integración (motor, parser, adaptador, Worker)
pnpm dev                  # frontend en http://localhost:4321/mercadofake/
pnpm dev:api              # Worker local (requiere apps/api/.dev.vars)
pnpm run test:e2e:build && pnpm test:e2e   # Playwright
```

Sin backend configurado, el sitio funciona con análisis manual y con una demostración claramente identificada (`?demo=1`). Los datos ficticios solo existen en tests y en ese modo.

## Puesta en marcha en producción

### 1. Credenciales de Mercado Libre

1. Creá una aplicación en <https://developers.mercadolibre.com.ar/devcenter> con una *Redirect URI* HTTPS (por ejemplo `https://nahuel404.github.io/mercadofake/`) y el permiso de lectura con `offline_access` (necesario para recibir refresh token).
2. Autorizá la app con tu cuenta abriendo:
   `https://auth.mercadolibre.com.ar/authorization?response_type=code&client_id=APP_ID&redirect_uri=REDIRECT_URI`
3. Copiá el `code` de la URL de retorno y canjealo (dentro de los 10 minutos):
   ```bash
   curl -X POST https://api.mercadolibre.com/oauth/token \
     -H 'content-type: application/x-www-form-urlencoded' \
     -d 'grant_type=authorization_code&client_id=APP_ID&client_secret=SECRET&code=TG-...&redirect_uri=REDIRECT_URI'
   ```
   Si la app tiene PKCE habilitado, agregá `code_challenge` al autorizar y `code_verifier` al canjear.
4. Guardá `refresh_token`: el Worker lo renueva solo y guarda la versión rotada en KV.

### 2. Cloudflare Worker

```bash
cd apps/api
pnpm exec wrangler login
pnpm exec wrangler kv namespace create CACHE     # pegá el id en wrangler.toml (sección kv_namespaces)
pnpm exec wrangler secret put ML_CLIENT_ID
pnpm exec wrangler secret put ML_CLIENT_SECRET
pnpm exec wrangler secret put ML_REFRESH_TOKEN
pnpm exec wrangler deploy
curl https://mercadofake-api.<subdominio>.workers.dev/api/health   # → "configured": true
```

Para despliegue automático, cargá en GitHub los secretos `CLOUDFLARE_API_TOKEN` (permiso *Edit Cloudflare Workers*) y `CLOUDFLARE_ACCOUNT_ID`.

### 3. GitHub Pages

- *Settings → Pages → Source*: **GitHub Actions**.
- *Settings → Secrets and variables → Actions → Variables*: `MERCADOFAKE_API_URL` = URL del Worker (sin barra final).
- Cada push a `main` corre tests unitarios, E2E y build, y despliega.

## Seguridad

- Allowlist de dominios (`mercadolibre.com.ar`, `www.`, `articulo.`, `meli.la`), sin credenciales ni puertos en la URL.
- Protección SSRF: el Worker solo llama a `api.mercadolibre.com` con rutas construidas a partir de IDs validados; las redirecciones de enlaces cortos se validan salto por salto.
- Timeouts (8 s), límite de tamaño de respuesta (2 MB) y de cuerpo de solicitud (4 KB), rate limiting por IP, CORS restringido y caché configurable.
- No es un proxy abierto. Las credenciales viven solo como secretos del Worker.
- Todo el contenido de las publicaciones se trata como no confiable: React escapa el texto y solo se muestran imágenes de `http2.mlstatic.com`.
- No se recopilan datos personales; el historial vive en `localStorage`.

## Mantenimiento

- **Pesos y umbrales:** `packages/risk-engine/src/config.ts`. La página de Metodología se genera desde ahí.
- **Especificaciones:** `packages/hardware-database/src/gpus.ts`. Ver [docs/hardware-database.md](docs/hardware-database.md).
- **Cambios de la API:** el adaptador está en `packages/marketplace-adapters/src/mercadolibre.ts`. Revisá periódicamente la documentación oficial (ver [docs/viabilidad.md](docs/viabilidad.md)).
- **Calibración futura:** exportá análisis en JSON, etiquetalos (fraude o legítimo) y ajustá pesos y umbrales comparando resultados.

## Limitaciones

- El análisis técnico cubre placas de video desktop. Otras categorías dan “Información insuficiente”.
- La comparación de precios requiere que la publicación esté asociada a un producto de catálogo con al menos 5 ofertas comparables.
- “Errores compartidos entre vendedores” queda sin verificar: requiere búsqueda de publicaciones, no disponible con el acceso actual.
- Las especificaciones de hardware están en estado `compiled` hasta su verificación manual.
- Un índice bajo no garantiza una compra segura, y uno alto no prueba un fraude.

## Licencia y atribución

Copyright 2026 [Nahuel](https://github.com/Nahuel404). Distribuido bajo la [Licencia Apache 2.0](LICENSE).

Podés usar, modificar y redistribuir el código, también con fines comerciales, siempre que:

- incluyas una copia de la licencia;
- **conserves el archivo [NOTICE](NOTICE) con la atribución al autor original** en toda redistribución o proyecto derivado;
- indiques los archivos que modificaste.

Los logotipos de MercadoFake son obra original del proyecto. Mercado Libre es una marca de sus respectivos titulares y se menciona solo con fines descriptivos.
