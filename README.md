# ThanPos Cloud

POS fiscal multi-tenant para bodegas venezolanas. Funciona en el navegador (PC y teléfono), vende sin internet y sincroniza al reconectar. Factura en bolívares con desglose `(G)` / `(E)`, imprime en 58 mm, 80 mm o carta y exporta un libro de ventas en Excel con la marca de tu negocio.

- **Frontend:** React 19 + Vite 7 + TypeScript + Tailwind 4
- **Backend:** Supabase (PostgreSQL + Auth + RLS + Realtime)
- **Offline:** IndexedDB + cola de ventas + bloques de correlativos reservados
- **PWA:** instalable en teléfono y PC, con caché de la aplicación
- **Reportes:** ExcelJS con Resumen Ejecutivo, Libro de Ventas Fiscal y Top Productos

---

## 1. Requisitos

- Node.js 20 o superior
- Una cuenta en [Supabase](https://supabase.com)
- Una cuenta en [Vercel](https://vercel.com) y en [GitHub](https://github.com)

## 2. Instalación local

```bash
npm install
cp .env.example .env
# completa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
npm run dev
```

La aplicación queda en `http://localhost:5173`. Para probarla desde un teléfono en la misma red usa la IP de tu PC (Vite se inicia con `--host`).

## 3. Crear el proyecto en Supabase

1. Entra a [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**.
2. Elige organización, nombre (por ejemplo `thanpos-cloud`), contraseña de base de datos y región (la más cercana: `us-east-1` o `sa-east-1`).
3. Espera a que termine de aprovisionar.
4. Abre **SQL Editor → New query**, pega **todo** el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**. Debe terminar sin errores.
5. Ve a **Project Settings → API** y copia:
   - `Project URL` → `VITE_SUPABASE_URL`
   - `anon public` → `VITE_SUPABASE_ANON_KEY`

> La clave `service_role` **no** se usa en el frontend. Nunca la pongas en `.env` ni en Vercel.

### Marcar tu cuenta como Super Admin

Después de registrarte en la aplicación:

1. **Authentication → Users** → copia el UUID de tu usuario.
2. **SQL Editor** y ejecuta:

```sql
update public.users
set is_superadmin = true
where email = 'tu-correo@ejemplo.com';
```

Al recargar verás el menú **Super Admin** para administrar negocios, estados (`active`, `past_due`, `suspended`), equipos conectados y límites de dispositivos.

## 4. Desplegar en Vercel

1. Sube este repositorio a GitHub.
2. En Vercel: **Add New → Project → Import** el repositorio.
3. Framework preset: **Vite**. Build: `npm run build`. Output: `dist`.
4. En **Environment Variables** agrega (Production, Preview y Development):

| Variable | Valor |
| --- | --- |
| `VITE_SUPABASE_URL` | URL del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | Clave anon pública |

5. **Deploy**. Cada `git push` a la rama principal vuelve a desplegar automáticamente.

`vercel.json` ya incluye las reglas de rewrite para que las rutas del hash-router y el service worker funcionen, y los encabezados de caché correctos para `sw.js`.

## 5. Impresión térmica sin diálogo

En Windows, Chrome/Edge pueden imprimir directo con `--kiosk-printing`.

1. Instala la impresora térmica y define el ancho de papel (58 mm u 80 mm) en las propiedades del driver.
2. Abre `ThanPos-Imprimir.bat` y edita la variable `URL` con la dirección de tu despliegue.
3. Doble clic al `.bat`: abre el POS en una ventana dedicada con impresión directa.
4. En **Ajustes → Factura** elige el formato (58 mm, 80 mm o carta), la impresora predeterminada y prueba con **Imprimir prueba**.

En teléfono, el navegador abre el diálogo del sistema; elige la impresora térmica Bluetooth/Wi-Fi o guarda como PDF. La plantilla de 58 mm usa 48 mm útiles para que no se corte el texto.

## 6. Vender sin internet

- La primera vez que abres el POS con internet se guardan en el dispositivo el catálogo, los clientes, la tasa y la configuración de factura.
- Al vender sin conexión, la venta se guarda en una cola local (IndexedDB) y recibe un correlativo de un bloque reservado (100 números por equipo).
- Cuando vuelve la conexión, la aplicación reintenta cada 30 segundos y también al reconectar o al recibir el evento del service worker. Cada venta lleva un `client_uuid` para que no se duplique.
- Si un equipo nunca reservó bloque, la venta offline usa un código provisional `OFF-...`; al sincronizar el servidor le asigna el correlativo fiscal definitivo.
- El indicador de la barra superior muestra las ventas pendientes y el botón de sincronización manual.

## 7. Reglas fiscales implementadas

- Todos los montos se guardan y se imprimen en **bolívares**. La tasa BCV se usa solo como referencia interna (opcional en la factura).
- Cálculos con `decimal.js` a 34 dígitos y redondeo comercial a 2 decimales; cantidades a 3 decimales.
- Productos **Exentos** se imprimen con `(E)` y no generan IVA. Productos **Gravados** se imprimen con `(G)` y generan IVA al 16 %.
- Desglose exacto en la factura: `SUBTTL`, `EXENTO`, `BI G16,00%`, `IVA G16,00%`, `TOTAL`, `CAMBIO`.
- El correlativo se asigna en el servidor dentro de una transacción atómica; una venta no puede quedar a medias.
- Las ventas anuladas se conservan para auditoría y dejan de sumar en los reportes.
- Un negocio `suspended` o `past_due` queda bloqueado en la interfaz y también en la base de datos (RLS y RPC), incluso si el dispositivo tiene la aplicación abierta o está sin conexión.

## 8. Estructura del proyecto

```
src/
  components/     UI base y AppShell
  lib/            auth, Supabase, dinero, offline, sync, factura, Excel
  pages/          POS, productos, clientes, facturas, caja, reportes, ajustes
supabase/
  schema.sql      Tablas, índices, RLS, Realtime, RPC y triggers
public/
  catalogo/       332 imágenes de productos (WebP)
  sw.js           Service worker
scripts/          Generación de íconos y catálogo
```

## 9. Comandos

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Typecheck + build de producción |
| `npm run preview` | Sirve el build local |
| `npm run icons` | Regenera los íconos PWA |
| `npm run catalog` | Optimiza el catálogo de imágenes |

## 10. Seguridad

- RLS activo en todas las tablas: cada negocio solo ve sus datos.
- Los triggers impiden que un usuario se auto-promueva a superadmin o que un negocio se reactive/cambie su plan por su cuenta.
- El superadmin administra negocios y equipos; no puede leer contraseñas (Supabase Auth las cifra).
- Las claves `service_role` no se incluyen en el repositorio ni en el frontend.
- La sesión se conserva en el dispositivo; el cierre de sesión la elimina.

## 11. Soporte rápido

- **No aparecen los datos:** revisa las variables de entorno en Vercel y vuelve a desplegar.
- **Error `tenant_suspended`:** el negocio está suspendido o vencido; reactívalo desde Super Admin.
- **La impresora corta texto:** confirma el ancho real del papel (48 mm útiles en 58 mm) y usa el formato correcto en Ajustes.
- **No sincroniza:** abre la app con internet y pulsa el botón de sincronizar; revisa que el service worker esté activo.
