# Facturación e impresión

## Implementación
- Plantilla: `src/lib/invoice.ts#buildInvoiceHTML` (58/80/letter).
- Impresión: iframe oculto + `window.print()` (`printHTML`).
- Reimpresión: `Facturas.tsx` usa venta guardada con items/payments snapshot.
- WhatsApp: `invoiceWhatsAppText`.
- Prueba: `printTest` desde Ajustes.

## Moneda
- Factura muestra Bs como principal; USD solo referencia (tasa/total ref).
- Excel exporta en Bs (`src/lib/excel.ts`).

## Riesgos
- Doble estilo preview (styles.css) vs impresión (inline CSS).
- Flags `show_tax_breakdown/show_cashier/show_footer` no se aplican completamente en plantilla.
- Reimpresión offline pendiente no disponible desde lista de pendientes.
