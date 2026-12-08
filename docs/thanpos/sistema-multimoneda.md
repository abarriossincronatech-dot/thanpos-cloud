# Sistema multimoneda

## Modelo actual
- Precio base catálogo: USD (`products.price_usd`).
- Venta/fiscal: Bs (campos *_bs), con snapshot de `rate` y equivalentes USD.
- Pagos: VES o USD por método (`money.ts#PAYMENT_METHODS`).
- Tasa: `exchange_rates` activa por tenant; editable en Ajustes; setup crea tasa inicial.

## Cálculo
- `money.ts#computeCart`: USD->Bs con tasa, descuento global prorrateado, IVA sobre base gravada.
- `create_sale` SQL recalcula server-side desde precio USD producto y tasa.

## Riesgos
- Preview cliente vs SQL puede diferir por centavos.
- No hay `exchange_rate_id` en venta (sí snapshot numérico de rate).
- No existe modo factura USD-only.
