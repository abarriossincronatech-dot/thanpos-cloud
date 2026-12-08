# Funcionamiento del POS

## Flujo venta
1. `POS.tsx` carga productos/clientes/tasa activa.
2. Carrito en USD base; `money.ts#computeCart` convierte a Bs por tasa, aplica descuentos, calcula IVA G/E.
3. Cobro mixto USD/VES (`PAYMENT_METHODS`).
4. Online: RPC `create_sale` (`supabase/schema.sql`) calcula/guarda atómicamente, descuenta stock, registra pagos/audit.
5. Offline: `offline.ts` toma correlativo reservado, construye venta local, encola outbox, descuenta stock local.
6. Sync: `sync.ts/offline.ts` reenvía outbox; idempotente por `client_uuid`.
7. Factura: `invoice.ts` genera HTML y imprime por iframe.

## Evidencia
- POS: `src/pages/POS.tsx` (confirmSale ~L181-289).
- RPC: `supabase/schema.sql` `create_sale`.
- Offline: `src/lib/offline.ts` `buildLocalSale/syncPendingSales`.
