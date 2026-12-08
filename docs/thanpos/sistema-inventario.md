# Sistema de inventario

## Modelo
- Stock actual en `products.stock` (no hay kardex/movimientos).
- Ajuste manual por CRUD en `src/pages/Productos.tsx`.

## Venta
- Online: `create_sale` descuenta `greatest(stock-qty,0)` solo si `stock>0`.
- Offline: `decrementLocalStock` en cache local; RPC descuenta al sincronizar.

## Riesgos
- ALTO: no hay validación de stock suficiente ni bloqueo FOR UPDATE (sobreventa posible).
- ALTO: `void_sale` no repone stock.
- MEDIO: sin trazabilidad de ajustes/mermas/entradas.
