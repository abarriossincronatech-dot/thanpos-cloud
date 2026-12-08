# Hoja de ruta de desarrollo

## Fase 0 (seguridad)
- Obtener acceso read-only Supabase/Vercel y comparar con repo.
- Exportar evidencia de schema/policies/env names.

## Fase 1 (decisiones)
- Decidir moneda de factura: modo configurable VES/USD (recomendado) vs forzar USD.
- Definir política de stock en venta y anulación.

## Fase 2 (cambios aditivos)
- Migración: `invoice_settings.invoice_currency` default VES.
- UI/plantilla: render factura por moneda de presentación usando snapshot.
- Mantener reimpresión histórica intacta.

## Fase 3 (integridad)
- RPC anulación con reversa stock/saldo transaccional.
- Endurecer validación de stock y RLS updates.

## Fase 4 (calidad)
- Tests de money/cart/invoice/create_sale.
- Banner de actualización PWA.
- Monitoreo de sync offline.
