# Despliegue Vercel

## Config observada
- `vercel.json`: Vite, `npm run build` (`tsc --noEmit && vite build`), output `dist`, rewrite SPA.
- Headers: no-cache SW, security headers.
- Env requeridas: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (públicas).

## No verificado
- Proyecto Vercel real, rama producción, dominios, historial deploys, envs reales (sin CLI/acceso).

## Actualización
- Nuevo deploy sirve nuevos assets; SW debe cambiar versión para forzar refresh de shell.
