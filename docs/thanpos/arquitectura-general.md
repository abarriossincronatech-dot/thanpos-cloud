# Arquitectura general (ThanPos Cloud)

## Stack
- Frontend: React 19 + TypeScript + Vite 7 (`package.json`).
- Estado: TanStack Query 5 (`src/main.tsx`, `src/lib/queries.ts`).
- Backend: Supabase Auth/Postgres/RPC/RLS/Realtime (`src/lib/supabase.ts`, `supabase/schema.sql`).
- UI: Tailwind v4, lucide-react, sonner. Dinero: decimal.js. Excel: exceljs.

## Diagrama
Navegador/PWA -> Supabase (Auth/REST/RPC/Realtime/Postgres) -> Vercel sirve SPA estática.

## Entrypoints
- `index.html` monta `#root` y carga `/src/main.tsx`.
- `src/main.tsx`: QueryClient + ThemeProvider + AuthProvider + App; registra `/sw.js`.
- `src/App.tsx`: gate Splash/Login/Setup/SuperAdmin/AppShell.
- `src/lib/router.ts`: hash router.

## Estado
- Auth/tenant global: `src/lib/auth.tsx`.
- Server cache: React Query.
- Offline local: IndexedDB `thanpos-offline` (`src/lib/offline.ts`).

## Riesgos
- Dependencia total de RLS/RPC para seguridad.
- SW actualiza silenciosamente (skipWaiting+claim).
- Sin tests automatizados.
