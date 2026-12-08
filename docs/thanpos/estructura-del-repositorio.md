# Estructura del repositorio

## Raíz
- `package.json` scripts/dev/build; deps React/Vite/Supabase/decimal.js/exceljs.
- `vite.config.ts` alias @->src, chunks supabase/excel/vendor.
- `vercel.json` SPA rewrite + headers.
- `supabase/schema.sql` esquema completo.
- `public/` PWA (sw.js, manifest, brand, catalogo).
- `scripts/` generate-icons.mjs, prepare-catalog.mjs.

## src/
- `main.tsx` bootstrap/SW.
- `App.tsx` gate por sesión/tenant.
- `components/AppShell.tsx` layout/nav/bloqueo.
- `components/ui.tsx` primitives.
- `lib/` supabase.ts, auth.tsx, types.ts, money.ts, offline.ts, sync.ts, queries.ts, invoice.ts, excel.ts, router.ts, theme.tsx, utils.ts.
- `pages/` Login, Setup, Inicio, POS, Productos, Clientes, Facturas, Caja, Reportes, Ajustes, SuperAdmin.
