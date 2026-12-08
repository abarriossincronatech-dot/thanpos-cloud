# Riesgos y dependencias

## Críticos
- DB/Vercel reales no verificados; posible drift con schema.sql local.

## Altos
- `void_sale` no repone stock ni saldo crédito.
- `create_sale` no bloquea sobreventa/stock insuficiente.
- SW skipWaiting sin UX de actualización.
- Sin migraciones versionadas.

## Medios
- Redondeo cliente/SQL puede diferir.
- Sales update RLS permisiva.
- Cuentas por cobrar sin libro de movimientos.
- Sync offline puede reasignar correlativo al fallback.

## Dependencias clave
- Supabase Auth/RPC/RLS/Realtime.
- Vercel hosting.
- IndexedDB/localStorage para offline.
- Tasa de cambio activa por tenant.
