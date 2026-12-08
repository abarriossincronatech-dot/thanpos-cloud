# Auditoría técnica consolidada — THANPOS (solo lectura)

**Fecha:** 2026-12-07  
**Modo:** SOLO LECTURA (sin cambios a app/DB/Vercel/Supabase).  
**Repo auditado:** `C:\Users\Anthony\thanpos-cloud` (main, limpio, up-to-date con origin `abarriossincronatech-dot/thanpos-cloud.git`, commit `04caf0d`).  
**Evidencia:** inspección directa de código + `supabase/schema.sql` + config.  
**Subagentes OpenCode lanzados (background):** `explore` (arquitectura/mapa), `cloud-architect` (Supabase/Vercel), `auditor-pos` (POS/multimoneda/inventario), `fiscal-print-engineer` (factura/impresión). Sus hallazgos deben incorporarse si aportan evidencia adicional; este informe consolida la evidencia directa verificada.

## 1. Resumen ejecutivo
ThanPos Cloud es una SPA PWA (React+TS+Vite) multi-tenant para bodegas venezolanas, con backend Supabase (Auth/Postgres/RPC/RLS/Realtime) y despliegue objetivo Vercel. El núcleo comercial funciona: catálogo USD, carrito y venta con cálculo fiscal en Bs (IVA 16% G/E), pagos mixtos Bs/USD, correlativo fiscal simple por tenant, reserva de correlativos para offline, cola de sincronización idempotente por `client_uuid`, impresión térmica/carta por HTML+`window.print()`, y exportación Excel.

Estado general: **funcional pero con riesgos operativos importantes** para evolución segura en producción (drift DB no verificable desde este entorno, anulaciones sin reversa de stock/saldo, stock puede quedar inconsistente por regla `stock>0`, PWA sin flujo de actualización visible, diferencias potenciales de redondeo cliente/SQL).

## 2. Tecnologías utilizadas
- React 19, TypeScript 5.9, Vite 7, Tailwind 4.
- TanStack Query 5 (offlineFirst), Sonner.
- Supabase JS 2 (Auth, PostgREST, RPC, Realtime).
- Decimal.js (dinero), ExcelJS (export), Sharp (scripts icon/catalog).
- PWA: manifest + service worker manual (`public/sw.js`).

## 3. Arquitectura general
```text
Navegador/PWA (React)
  ├─ AuthProvider (Supabase Auth + perfil/membresía/tenant/device)
  ├─ React Query (cache + fallback IndexedDB bundle)
  ├─ POS/UI pages
  ├─ Offline: IndexedDB (bundle + outbox + invoice_blocks)
  └─ Sync: RPC create_sale / reserve_invoice_block
        ↓
Supabase (Postgres + RLS + RPC + Realtime)
  ├─ tablas tenant-scoped
  ├─ RPC transaccionales (create_sale, register_device, create_tenant...)
  └─ Realtime (tenants/products/sales/sale_items/tenant_devices)
        ↓
Vercel (static SPA build dist) + Service Worker
```

## 4. Funcionamiento del POS
- Carrito en `POS.tsx`: líneas con `priceUsd`, `taxType`, qty, descuento manual/global.
- Cálculo en `money.ts#computeCart`: convierte USD->Bs con tasa, prorratea descuento global en céntimos Bs, calcula exento/gravado/IVA/total.
- Confirmación online (`POS.tsx#confirmSale`): RPC `create_sale` y luego fetch de venta completa para imprimir.
- Confirmación offline: `takeInvoiceNumber()` de bloque local, `buildLocalSale()`, `queueSale()`, decremento stock local.
- Impresión: `invoice.ts#printInvoice` via iframe oculto.

## 5. Mapa del código fuente (rutas clave)
| Ruta | Responsabilidad |
|---|---|
| `src/main.tsx` | bootstrap app, QueryClient, SW register |
| `src/App.tsx` | gate auth/setup/tenant/shell |
| `src/lib/router.ts` | rutas hash |
| `src/lib/supabase.ts` | cliente Supabase/env |
| `src/lib/auth.tsx` | sesión, tenant, device, realtime status |
| `src/lib/types.ts` | modelo TS |
| `src/lib/money.ts` | precisión/conversión/cálculo carrito |
| `src/lib/offline.ts` | IndexedDB, outbox, bloques correlativo, venta local |
| `src/lib/sync.ts` | sincronización automática |
| `src/lib/queries.ts` | lecturas/mutaciones React Query |
| `src/lib/invoice.ts` | HTML/print/WhatsApp factura |
| `src/lib/excel.ts` | exportación Excel |
| `src/pages/POS.tsx` | venta/cobro |
| `src/pages/Facturas.tsx` | historial/reimpresión/anulación UI |
| `src/pages/Productos.tsx` | CRUD productos/import catálogo |
| `src/pages/Ajustes.tsx` | negocio, factura, tasa, equipos, importación |
| `src/pages/SuperAdmin.tsx` | control tenants/devices/estado |
| `supabase/schema.sql` | esquema completo, RPC, RLS, realtime |
| `vercel.json` | deploy SPA/headers/cache |
| `public/sw.js` | cache PWA/offline shell |

## 6. Estructura de Supabase
Tablas: `users`, `tenants`, `tenant_members`, `tenant_devices`, `products`, `customers`, `exchange_rates`, `invoice_settings`, `cash_sessions`, `cash_movements`, `sales`, `sale_items`, `sale_payments`, `tenant_counters`, `invoice_blocks`, `audit_logs`.

RPC/funciones: `is_superadmin`, `is_member`, `is_tenant_writable`, `tenant_of`, `next_counter`, `reserve_invoice_block`, `create_tenant`, `register_device`, `create_sale`, `void_sale`, `handle_new_user`, `guard_user_privileges`, `guard_tenant_privileges`.

RLS: habilitado en todas; aislamiento por membresía; escritura bloqueada por tenant no activo; superadmin con acceso global de lectura/control.

## 7. Relaciones de BD (resumen)
- `tenants 1:N` products/customers/sales/cash_sessions/exchange_rates/devices/audit_logs/invoice_blocks.
- `tenants 1:1` invoice_settings.
- `users N:M tenants` via tenant_members.
- `sales 1:N sale_items`, `sales 1:N sale_payments`.
- `sales -> customers (nullable)`, `sale_items -> products (nullable)`.
- `cash_sessions 1:N cash_movements`.

## 8. Funcionamiento del inventario
- Stock vive en `products.stock`.
- Venta online: RPC descuenta en SQL `greatest(stock-qty,0)` **solo cuando `stock > 0`** (schema.sql `create_sale`).
- Venta offline: se descuenta stock en cache local (`decrementLocalStock`); al sincronizar, RPC vuelve a descontar en DB (autoridad final). 
- Anulación: `void_sale` solo marca `sales.status='anulada'`; **no repone stock**.
- Ajustes manuales: por UI de productos (CRUD/update), no hay módulo de movimientos de inventario dedicado.

## 9. Funcionamiento de facturación
- Factura HTML en `invoice.ts` con datos tenant+invoice_settings+sale snapshot.
- Siempre moneda principal Bs (`Bs ...`), incluye tasa y referencia USD.
- Reimpresión usa la venta guardada (snapshot de montos/rate/items/payments) — adecuado para histórico.
- Impresión: iframe oculto + `window.print()`; formatos 58/80/letter.
- WhatsApp comparte texto con total Bs/tasa/IVA.

## 10. Funcionamiento multimoneda
- Base de precios: USD (`products.price_usd/cost_usd`).
- Visualización/cobro fiscal: Bs calculado por tasa.
- Pagos: USD o VES según método (`money.ts#PAYMENT_METHODS`).
- Tasa: tabla `exchange_rates` (is_active). Se captura en `sales.rate` (snapshot numérico).
- No hay selector de moneda de factura; no hay modo USD-only.

## 11. Configuración Vercel
- `vercel.json`: Vite, build `npm run build` (`tsc --noEmit && vite build`), output `dist`, SPA rewrite, headers seguridad básicos, no-cache para `sw.js`.
- No se pudo verificar proyecto Vercel real (sin CLI/token). Confirmar en dashboard: proyecto, rama producción, env vars, dominio, previews.

## 12. Sistema actual de actualizaciones
- Código: GitHub -> Vercel (presunto por repo+vercel.json).
- DB: `supabase/schema.sql` único (no migraciones versionadas por archivos). Riesgo alto de drift.
- Cliente: SW cachea shell; al nuevo deploy el SW nuevo se instala y toma control tras activación. No hay banner "actualización disponible".

## 13. Seguridad y aislamiento de clientes
- Aislamiento por `tenant_id` en tablas y RLS `is_member`.
- Escrituras bloqueadas por `is_tenant_writable` (tenant active).
- Superadmin global (flag en `users`).
- Dispositivos con límite y revocación.
- Riesgos: grants amplios a authenticated (mitigados por RLS); sales update policy permisiva para miembros writable; no verificado RLS efectivo en DB real.

## 14. Problemas encontrados (con severidad)
| Sev | Hallazgo | Evidencia | Consecuencia | Recomendación |
|---|---|---|---|---|
| CRÍTICO | No verificación de DB/Vercel productivos reales (sin acceso CLI/dashboard) | entorno sin gh/vercel/supabase | posible drift schema/policies/config | obtener acceso read-only y comparar schema/RLS/env/proyecto |
| ALTO | `void_sale` no repone stock ni revierte saldo crédito | `schema.sql` fn `void_sale` | inventario/cuentas por cobrar inconsistentes | RPC transaccional de anulación con reversa + auditoría; no borrar histórico |
| ALTO | `create_sale` descuenta stock solo si `stock > 0` | `schema.sql` create_sale | ventas pueden no descontar stock cuando ya está en 0; inconsistencia | validar stock disponible y definir política (permitir negativo explícito o bloquear) |
| ALTO | PWA update silenciosa (`skipWaiting`) sin UX de versión | `public/sw.js`, `main.tsx` | sesiones largas pueden mezclar estado/cliente viejo | añadir flujo de actualización con aviso y reload controlado |
| ALTO | Schema único no versionado en migraciones incrementales | solo `supabase/schema.sql` | riesgo al evolucionar prod | adoptar migraciones versionadas/idempotentes (Supabase migrations) |
| MEDIO | Redondeo cliente vs SQL puede diferir en centavos | `money.ts` vs `create_sale` SQL | totales preview != guardado en casos borde | centralizar cálculo en RPC o alinear reglas/pruebas de centavos |
| MEDIO | `sales` tiene policy update para miembros writable | RLS `sales_write` | superficie de modificación mayor a la necesaria | restringir update a service/RPC o columnas/roles específicas |
| MEDIO | Cuentas por cobrar incompletas (solo balance_usd incrementa en crédito) | create_sale + customers | difícil gestionar cobros/reversiones | modelo de movimientos de crédito/cobros |
| MEDIO | No existe `exchange_rate_id` en sale | `sales` schema | snapshot numérico existe, pero no trazabilidad a registro tasa | agregar columna nullable aditiva en futuro |
| BAJO | `.bat` con dominio hardcodeado | `ThanPos-Imprimir.bat` | confusión operativa | documentar/parametrizar |
| BAJO | Rutas locales Windows en scripts | `scripts/prepare-catalog.mjs` | no portable | parametrizar por env |

## 15. Riesgos identificados (futuros cambios)
- Pérdida de datos por migración destructiva.
- Cambio de moneda por defecto afectando tenants existentes.
- Recalculo de ventas históricas (prohibido).
- Ruptura de POS offline por cambio de payload RPC.
- Incompatibilidad de clientes con app vieja abierta durante deploy.

## 16. Propuesta segura — Requisito A (factura 100% en divisas)
**Objetivo:** imprimir factura completamente en una divisa (USD) sin mezclar monedas y sin dañar históricos.

**Decisión funcional recomendada (A/B):**
- **A (recomendada):** modo configurable de moneda de presentación de factura (`VES` actual, `USD`). Por defecto mantener `VES` para compatibilidad fiscal/operativa actual. Permitir `USD` por tenant o por impresión.
- **B (no recomendada por defecto):** forzar siempre USD. Riesgo: confusión fiscal en Venezuela y conversión visual de históricos Bs.

**Diseño seguro (aditivo):**
1. Agregar en `invoice_settings` columna aditiva `invoice_currency` (`VES`|`USD`, default `VES`) — migración idempotente.
2. No cambiar `sales` históricos. Usar snapshot existente: `rate`, `*_bs`, `*_usd`, `unit_price_usd/bs`, `amount_bs/usd`.
3. En `invoice.ts`, renderizar según modo:
   - USD: unitarios/totales/impuestos/descuento/pagos/cambio en USD. Calcular USD desde snapshot (preferir campos USD guardados; donde solo hay Bs, dividir por `sale.rate` con round2 y documentar).
   - Mantener referencia de tasa opcional.
4. Ajustar `POS.tsx` modal preview, `Facturas.tsx` detalle/reimpresión, `excel.ts`, `invoiceWhatsAppText`.
5. No tocar RPC `create_sale` inicialmente (ya guarda ambos). 
6. Pruebas: venta nueva USD-only, reimpresión histórica Bs, pago mixto, descuento, IVA.

## 17. Propuesta segura — Requisito B (Bs moneda predeterminada)
**Realidad actual:** Bs ya es la moneda de presentación fiscal; precios base son USD. No hay setting "currency default" único.

**Cambio seguro:**
- Definir explícitamente "moneda predeterminada" como **moneda de interfaz/pago/factura por defecto = VES/Bs** para nuevos tenants, sin tocar existentes.
- Setup/Ajustes: default `invoice_currency='VES'` (nuevo campo) y método de pago inicial `efectivo_bs` (ya es así).
- No cambiar productos/precios USD base.
- No migrar tenants existentes automáticamente; solo default cuando el campo sea NULL en creación.

## 18. Plan de pruebas / regresión (mínimo)
- Auth login/logout/sesión expirada.
- Navegación módulos.
- CRUD producto/categoría/stock mínimo.
- Venta Bs, USD, mixta; descuento; IVA G/E.
- Impresión 58/80/carta + reimpresión histórica.
- Offline: venta sin internet, numeración reservada, reconexión y sync idempotente.
- Anulación (verificar impacto stock/saldo antes de tocar).
- Caja apertura/cierre/movimientos.
- Reportes/Excel.
- Multi-tenant: usuario A no ve tenant B.
- Actualización: comparar conteos inventario/ventas antes-después deploy sin operaciones.

## 19. Hoja de ruta recomendada
1. **Congelar conocimiento** (este contexto) y obtener accesos read-only a Supabase/Vercel reales.
2. **Comparar schema real vs `schema.sql`** (sin aplicar cambios).
3. Definir decisión de negocio A/B para factura divisas.
4. Diseñar migración aditiva versionada (`invoice_currency`, opcional `exchange_rate_id`).
5. Implementar modo presentación factura en entorno de prueba.
6. Corregir `void_sale` con RPC reversible y pruebas.
7. Endurecer política de stock y RLS updates.
8. Agregar pruebas automatizadas de money/cart/invoice.
9. Plan de despliegue gradual y rollback. 

## 20. Conexiones/infra (estado de verificación)
- **GitHub:** verificado localmente (remote origin ThanPos Cloud).
- **Supabase:** proyecto no verificable desde este entorno (no CLI/auth). Solo schema local inspeccionado.
- **Vercel:** no verificable (no CLI/auth). Solo `vercel.json` inspeccionado.
- **Secretos:** no expuestos. `.env` local existe pero no fue leído.
