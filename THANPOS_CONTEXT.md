# THANPOS_CONTEXT (memoria técnica)

> Auditoría SOLO LECTURA realizada el 2026-12-07 sobre el repo local. No se modificó código, DB, Vercel ni Supabase. No se expusieron secretos.

## 1) Identidad del proyecto
- **Nombre:** ThanPos Cloud (`package.json` name `thanpos-cloud`, v2.0.0)
- **Descripción:** POS multimoneda, fiscal y multi-tenant para bodegas venezolanas.
- **Repo local:** `C:\Users\Anthony\thanpos-cloud` (git limpio, rama `main`, up-to-date con `origin/main`)
- **Remote:** `https://github.com/abarriossincronatech-dot/thanpos-cloud.git`
- **Último commit visto:** `04caf0d ThanPos Cloud: POS fiscal multi-tenant con offline, facturacion en Bs y exportacion Excel`
- **Workspace auditado:** solo este repo (el workspace abierto `C:\Users\Anthony\Downloads\p1` no contiene Thanpos).

## 2) Stack real (evidencia: `package.json`, `vite.config.ts`)
- Frontend: React 19 + TypeScript + Vite 7 (`type: module`).
- Estado/async: TanStack React Query 5 (`networkMode: offlineFirst` en queries).
- Backend/BaaS: Supabase (`@supabase/supabase-js`) — Auth + Postgres + RPC + Realtime.
- UI: Tailwind CSS v4 (`@tailwindcss/vite`), lucide-react, sonner, clsx/tailwind-merge.
- Precisión monetaria: `decimal.js`.
- Exportación: `exceljs`.
- PWA: `public/manifest.webmanifest` + `public/sw.js` + registro en `src/main.tsx`.
- No hay backend propio Node/Express; la lógica crítica está en frontend + SQL/RPC Supabase.

## 3) Entrypoints y composición
- `index.html` → monta `#root`.
- `src/main.tsx`: crea `QueryClient` (staleTime 30s, retry 1, refetchOnWindowFocus false, queries networkMode offlineFirst), envuelve `ThemeProvider` + `AuthProvider` + `App` + `Toaster`; registra SW `/sw.js` en `load`.
- `src/App.tsx`: gate por estado: loading→`Splash`; sin sesión→`LoginPage`; sesión sin tenant y no superadmin→`SetupPage`; superadmin sin tenant→`SuperAdminPage`; con tenant→`AppShell + CurrentPage`.
- `src/lib/router.ts`: router hash simple (`#/inicio|pos|productos|clientes|facturas|caja|reportes|ajustes|superadmin`).
- `src/components/AppShell.tsx`: navegación, rate pill, sync status, bloqueo por tenant (`BlockedScreen` para suspended/past_due/device_limit; past_due permite ver pero shell lo maneja), tema, logout.

## 4) Mapa de archivos (src/)
- `src/lib/supabase.ts`: cliente Supabase con env `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`; `isSupabaseConfigured`; storageKey `thanpos-cloud-auth`.
- `src/lib/types.ts`: tipos de dominio (Tenant/Membership/UserProfile/Product/Customer/Sale/SaleItem/SalePayment/CashSession/ExchangeRate/InvoiceSettings/Cart*).
- `src/lib/auth.tsx`: sesión, carga perfil/membresía/tenant/settings; bootstrap perfil; cache offline (IndexedDB) de profile/membership/invoice; registro de dispositivo (`register_device` RPC) y heartbeat `last_seen` cada 60s; realtime sobre `tenants` (suspensión/reactivación instantánea); `createTenant` RPC.
- `src/lib/money.ts`: Decimal.js ROUND_HALF_UP; formateo Bs/USD (`es-VE`/`en-US`); `parseNumber` tolera formato VE; conversión USD/VES; métodos de pago con moneda; cálculo de carrito (`computeCart`) con descuento global prorrateado en céntimos Bs, IVA por línea `tax_type G/E`, total en Bs y USD ref.
- `src/lib/offline.ts`: IndexedDB `thanpos-offline` (kv/outbox/blocks); cache bundle tenant/productos/clientes/tasa/settings; reserva de bloque correlativos (`reserve_invoice_block`); cola outbox de ventas; `buildLocalSale` (venta local para imprimir/sincronizar); `syncPendingSales` idempotente por `client_uuid`; fallback si `invoice_not_reserved/duplicate`; decremento stock local optimista.
- `src/lib/sync.ts`: hook `useSyncStatus` (online/offline, pending count, sync cada 30s + al reconectar + Background Sync message `THANPOS_SYNC`).
- `src/lib/queries.ts`: React Query hooks (products/customers/sales/sale/detail/rates/cash/devices/audit/superadmin) + `fetchOfficialRate` (DolarAPI/BCV Today) + cache bundle fallback.
- `src/lib/invoice.ts`: render HTML factura (58/80/letter), impresión por iframe oculto (`window.print()`), texto WhatsApp, factura de prueba.
- `src/lib/excel.ts`: exportación Excel (ExcelJS). (ver doc facturación).
- `src/lib/utils.ts`: helpers (uuid, formatDate, normalizeText, etc.).
- `src/lib/theme.tsx`: tema y color de marca.
- Páginas: `Login.tsx`, `Setup.tsx`, `Inicio.tsx`, `POS.tsx`, `Productos.tsx`, `Clientes.tsx`, `Facturas.tsx`, `Caja.tsx`, `Reportes.tsx`, `Ajustes.tsx`, `SuperAdmin.tsx`.
- `src/styles.css`: estilos + reglas `.receipt*` y `@media print`.
- `scripts/generate-icons.mjs`, `scripts/prepare-catalog.mjs`.
- `public/sw.js`, `public/manifest.webmanifest`, `public/brand/*`.

## 5) Base de datos Supabase (evidencia: `supabase/schema.sql`)
### Tablas
- `users` (perfil 1:1 auth.users, `is_superadmin`).
- `tenants` (negocio/tenant; status `active|past_due|suspended`, plan, device_limit, theme_color, tax_rate, logo_url).
- `tenant_members` (tenant_id,user_id,role owner/admin/cashier, active).
- `tenant_devices` (dispositivo, last_seen, revoked).
- `products` (tenant_id, name/sku/barcode/category, `price_usd` numeric(14,4), `cost_usd`, `tax_type` G/E, `stock` numeric(14,3), min_stock, active).
- `customers` (balance_usd, credit_limit_usd, active).
- `exchange_rates` (rate numeric(18,4), source, is_active).
- `invoice_settings` (1:1 tenant; paper_width 58/80/letter, flags de display, prefix).
- `cash_sessions` / `cash_movements`.
- `sales` (invoice_number/code, rate, montos *_bs/*_usd, status completada/anulada, client_uuid, offline_created, synced_at). UNIQUE (tenant_id, invoice_number) + UNIQUE parcial (tenant_id, client_uuid).
- `sale_items` (snapshot por renglón: qty, unit_price_usd/bs, discount/tax/subtotal/total bs/usd, cost_usd).
- `sale_payments` (method, currency USD/VES, amount, amount_usd, amount_bs).
- `tenant_counters` (correlativos por tenant).
- `invoice_blocks` (reservas de correlativos para offline).
- `audit_logs`.

### Funciones/RPC (SECURITY DEFINER)
- `is_superadmin()`, `is_member(p_tenant)`, `is_tenant_writable(p_tenant)`, `tenant_of(p_user)`.
- `next_counter`, `reserve_invoice_block(p_size,p_device_id)`.
- `create_tenant(...)`: crea tenant+member owner+invoice_settings+tasa inicial+contador+catálogo seed opcional+audit.
- `register_device(...)`: valida tenant activo y límite; inserta device.
- `create_sale(...)`: valida auth/membresía/tenant activo/rate; idempotencia por `client_uuid`; usa número reservado de `invoice_blocks` o `next_counter`; toma precios/stock/impuesto desde DB (`products.price_usd/tax_type/cost_usd/stock`, `tenants.tax_rate`); calcula subtotal/exento/base/IVA/total en Bs y USD ref; inserta sale/items/payments; descuenta stock (`greatest(stock-qty,0)` solo si `stock>0`); actualiza balance_usd en crédito; audita. Retorna JSON resumen.
- `void_sale(p_sale)`: owner/admin o superadmin; marca anulada + audit. **NO repone stock ni revierte saldo/crédito** (ver riesgos).
- Triggers: `on_auth_user_created` -> `handle_new_user`; `guard_user_privileges`; `guard_tenant_privileges`.
- RLS habilitado en todas las tablas; políticas por membresía/tenant; escritura bloqueada si tenant no activo (`is_tenant_writable`); `sales/sale_items/sale_payments` lectura por miembro, insert de ventas vía RPC (no policy insert directa), update sales permitido a miembro writable (usado por void/update controlado por RPC/privilegios).

### Realtime publication
`tenants`, `products`, `sales`, `sale_items`, `tenant_devices`.

## 6) Flujo POS real (evidencia: `src/pages/POS.tsx`, `money.ts`, `offline.ts`, `schema.sql`)
1. POS carga productos/clientes/tasa activa (React Query, con fallback cache bundle).
2. Usuario arma carrito (`CartLine` en USD base por producto). Tasa editable en pantalla (`rateInput`, se precarga con tasa activa).
3. `computeCart` calcula en Bs usando tasa: `unitBs = round2(priceUsd*rate)`, descuentos (manual USD + global USD prorrateado), neto, IVA solo G (`taxRate` tenant, default 16), total Bs y total USD ref (`totalBs/rate`).
4. Cobro: pagos mixtos (VES/USD, métodos con moneda), valida monto >= total USD.
5. Si online: RPC `create_sale` con items `{product_id, qty, discount_bs}` + payments + rate + customer/note/cashier + client_uuid. Luego lee venta completa (`sales + sale_items + sale_payments`) y muestra modal/imprime.
6. Si offline/falla de red: reserva/toma número de bloque local (`takeInvoiceNumber`), construye venta local (`buildLocalSale`), encola en IndexedDB outbox (`queueSale`), decrementa stock local cache, permite imprimir.
7. Sync: `syncPendingSales` reenvía outbox; idempotente por client_uuid; si correlativo reservado falla, reintenta con `p_invoice_number=null`.

## 7) Modelo monetario (hallazgo clave)
- **Moneda base de catálogo/precio:** USD (`products.price_usd`, `cost_usd`).
- **Moneda fiscal/contable de la venta:** Bs (campos *_bs en sales/items/payments; IVA calculado en Bs).
- **Tasa:** `exchange_rates` por tenant (`is_active`); se captura en `sales.rate` y se usa para calcular montos Bs en RPC. También se guarda `total_usd` y montos USD.
- **Snapshot:** se guardan `rate`, `unit_price_usd`, `unit_price_bs`, totales Bs/USD, pagos en ambas monedas. Esto ayuda a reimpresión histórica.
- **Riesgo:** la tasa NO se guarda como referencia foránea inmutable a `exchange_rates.id`; se guarda valor numérico `rate` en sale (bien) pero no hay `exchange_rate_id` ni hash de origen. Aun así el valor queda snapshot en venta.
- **Conversión:** cliente usa Decimal.js ROUND_HALF_UP; SQL usa round(...,2/4) numeric. Puede haber pequeñas diferencias de centavos entre preview cliente y RPC (riesgo MEDIO de consistencia visual vs guardado).
- **Factura actual:** siempre muestra Bs como moneda principal (`formatBsPlain`, "Bs ..."); muestra referencia USD/tasa al final. NO hay modo "factura 100% en divisa".

## 8) Facturación/impresión
- `src/lib/invoice.ts`: HTML factura; moneda principal Bs; incluye tasa "Bs X por USD" y "Total ref. $..."; paper 58/80/letter; impresión iframe oculto (`printInvoice`/`printHTML`). No depende de servidor.
- `src/pages/Facturas.tsx`: lista ventas, detalle, reimpresión (`printInvoice` con sale guardada) y copia.
- `src/pages/POS.tsx`: post-venta muestra preview e imprime/WhatsApp.
- `ThanPos-Imprimir.bat`: solo abre Chrome en modo app a URL hardcodeada `https://thanpos.bodegapos.online/` (no es impresor local).
- `src/lib/excel.ts`: exporta reportes (revisar para moneda al implementar Req A).

## 9) Auth / multi-tenant / seguridad
- Auth Supabase email+password. Perfil en `public.users`.
- Aislamiento por `tenant_id` + RLS `is_member(tenant_id)`; superadmin bypass lectura/gestión global.
- `tenant_members` define pertenencia/rol; `create_tenant` asigna owner.
- Dispositivos: registro por RPC con límite de plan; heartbeat; bloqueo UI por `device_limit`.
- Estado tenant: `suspended/past_due` bloquea escrituras por RLS (`is_tenant_writable`) y RPCs chequean estado; UI se bloquea en tiempo real por canal Realtime.
- Riesgo: `grant select, insert, update, delete on all tables ... to authenticated` (schema.sql) depende de RLS para seguridad; correcto pero sensible. Revisar políticas de `sales` update y `audit_logs` insert.
- `void_sale` no revierte inventario/saldo crédito (riesgo funcional/contable ALTO).

## 10) Despliegue / actualización
- `vercel.json`: framework Vite, build `npm run build`, output `dist`, SPA rewrite a index.html excluyendo assets/sw/manifest.
- PWA service worker (`public/sw.js`, VERSION `thanpos-cloud-v2.0.0`): precache shell; network-first para navegación con fallback index.html; cache-first/network update para assets; ignora Supabase `/rest/ /auth/ /realtime/`. Al activar borra caches viejos.
- Actualización cliente: nuevo deploy Vercel sirve nuevo `index.html`/assets; SW actualiza cache. No hay UI de "nueva versión disponible"; `skipWaiting` ocurre en install (puede activar en reload). Riesgo de mezcla de versiones si hay pestañas abiertas.
- Variables de entorno: solo `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (públicas). No service role en front.
- `.env` existe localmente (no leído/no expuesto). `.env.example` tiene placeholders.

## 11) Requisitos futuros (análisis previo, NO implementar)
### A. Factura completamente en divisas
- Estado actual: factura/preview/impuestos/totales en Bs; USD solo referencia.
- Opción A (recomendada para menor riesgo): imprimir en la moneda de presentación elegida por venta/config, pero **mantener contabilidad base actual** (USD base producto + Bs fiscal) y snapshot. Para "100% divisa" mostrar USD en todos los campos (unitario, subtotal, IVA, total, pagos) usando datos snapshot USD/BS convertidos con `sale.rate` guardada.
- Opción B (forzar siempre divisa): convertir Bs->USD para ventas históricas Bs; riesgo de redondeo/expectativa fiscal. No cambiar moneda contable histórica.
- Implicaciones: agregar campo de `display_currency` o `invoice_currency_mode` en settings/venta (aditivo); no recalcular ventas históricas; reimpresión debe usar snapshot guardado. Ajustar `invoice.ts`, `POS.tsx` preview/WhatsApp, `Facturas.tsx`, `excel.ts`, tests.
- Decisión de negocio pendiente: ¿factura legal/fiscal en Venezuela debe mostrar Bs? (alto riesgo regulatorio/práctico). Implementar como modo configurable, default manteniendo comportamiento actual.

### B. Bs como moneda predeterminada
- Hallazgo: no existe "moneda predeterminada" configurable; el sistema ya opera con Bs como moneda fiscal de visualización y USD como moneda base de precios. "Bs predeterminado" puede interpretarse como: moneda de display/pago por defecto en POS, formato, o moneda principal.
- Defaults actuales: pago inicial `efectivo_bs` (POS), tasa inicial manual en Setup (36.5 hardcodeado en UI), productos en USD.
- Cambio seguro: solo defaults UI/config para **nuevos tenants** (setup/seed/settings). No migrar tenants existentes. No alterar precios USD ni históricos.
- Lugares a tocar en implementación futura: `Setup.tsx`, `Ajustes.tsx`, `POS.tsx` (moneda de pago por defecto/orden), `money.ts` (labels), settings schema (campo aditivo), docs.

## 12) Riesgos priorizados (evidencia)
- **CRÍTICO:** No se pudo inspeccionar Supabase/Vercel reales por falta de CLI/auth en este entorno; no se confirma drift entre `schema.sql` local y DB productiva. `.env` local existe (no leído) pero no se verificó correspondencia proyecto.
- **ALTO:** `void_sale` anula venta pero no repone stock ni revierte `customers.balance_usd`/movimientos (schema.sql). Inconsistencia inventario/cuentas por cobrar.
- **ALTO:** actualización PWA sin aviso de versión; SW hace `skipWaiting()` en install y clientes controlan al activar. Posible mezcla temporal en sesiones largas.
- **ALTO:** `create_sale` descuenta stock solo si `stock > 0` (`if v_product.stock > 0 then update ... greatest(stock-qty,0)`); productos con stock 0/negativo no se normalizan igual y permite vender sin stock? (de hecho no bloquea venta por stock insuficiente). Riesgo de sobreventa/stock negativo lógico.
- **MEDIO:** diferencia de redondeo posible cliente (Decimal.js) vs SQL numeric round en totales/descuentos prorrateados.
- **MEDIO:** pagos con `method='credito'` actualizan `balance_usd` pero no hay modelo de cuentas por cobrar/pagos de deuda completo ni reversión.
- **MEDIO:** políticas RLS permiten `update` en `sales` para miembros writable (además RPC void). Debe limitarse a campos/roles estrictos.
- **MEDIO:** `reserve_invoice_block`/sync fallback reasigna correlativo si bloque falta; puede romper secuencia esperada por usuario (pero evita perder venta).
- **BAJO:** `ThanPos-Imprimir.bat` apunta a dominio hardcodeado.
- **BAJO:** catálogo seed y scripts contienen datos de ejemplo/rutas locales Windows.

## 13) Cómo continuar (regla operativa)
Antes de cualquier cambio: leer este contexto + `docs/thanpos/*`, identificar tablas/queries/RPC afectadas, evaluar compatibilidad backward, preparar migración aditiva + rollback + pruebas en entorno no productivo. No tocar ventas históricas. No cambiar defaults de tenants existentes sin migración explícita y segura.
