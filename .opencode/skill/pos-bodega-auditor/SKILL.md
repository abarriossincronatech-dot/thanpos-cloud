---
name: pos-bodega-auditor
description: Audita y corrige un POS fiscal para bodegas venezolanas (ThanPos Cloud o similar) revisando precisión decimal, IVA 16% vs exento, factura en Bs, impresión térmica 58/80 mm, PWA offline con sincronización, Supabase multi-tenant con RLS y panel Super Admin. Úsala cuando el usuario pida auditar, arreglar o ampliar un punto de venta, facturación fiscal venezolana o gestión de negocios.
---

# Auditor de POS para bodegas (Venezuela)

Trabaja como auditor técnico y fiscal. No des nada por bueno: revisa el código real, calcula con números concretos y deja evidencia de cada hallazgo.

## Reglas de oro

1. **Todo en español.** Interfaz, mensajes, reportes, commits y resumen final.
2. **La factura es en bolívares.** La tasa BCV es referencia interna; nunca imprimas totales en USD como si fueran fiscales.
3. **Precisión:** usa `decimal.js` (o equivalente). 2 decimales para dinero, 3 para cantidades, redondeo comercial (half-up). Prohibido `parseFloat` suelto para acumular.
4. **Impuesto:** Gravado 16% con indicador `(G)`; Exento con `(E)` y sin IVA. El desglose debe ser exacto: `SUBTTL`, `EXENTO`, `BI G16,00%`, `IVA G16,00%`, `TOTAL`, `CAMBIO`.
5. **Correlativo atómico:** el servidor asigna el número dentro de una transacción. Sin huecos ni duplicados. Para offline, bloques reservados + `client_uuid` idempotente.
6. **Offline real:** vender, imprimir y encolar sin internet; sincronizar al reconectar. Si la app no abre sin red, no es offline.
7. **Multi-tenant:** RLS en todas las tablas, sin fugas entre negocios. La suspensión se valida en base de datos, no solo en la UI.
8. **Impresión:** 58 mm usa ~48 mm útiles; 80 mm usa ~72 mm; carta para reportes. `@media print` sin controles de pantalla.

## Checklist de auditoría

### Dinero y fiscal
- [ ] Cada línea calcula descuento, base e IVA por separado y luego suma.
- [ ] Exento y gravado se agrupan correctamente aunque haya descuento global.
- [ ] El cambio (`CAMBIO`) se calcula sobre pagos en Bs y divisas convertidas a la tasa de la venta.
- [ ] La tasa usada queda guardada en la venta (no se recalcula con la tasa actual).
- [ ] Ventas anuladas no suman en reportes pero se conservan.
- [ ] Libro de ventas cuadra: suma de facturas = total general del reporte.

### Offline y sincronización
- [ ] IndexedDB guarda catálogo, clientes, tasa y configuración.
- [ ] La cola de ventas sobrevive recarga y cierre del navegador.
- [ ] Reintento automático (online, intervalo, mensaje del service worker).
- [ ] Reintento idempotente: el mismo `client_uuid` no crea dos ventas.
- [ ] El correlativo offline no choca con el del servidor.

### Seguridad
- [ ] RLS activo y probado con dos negocios distintos.
- [ ] `service_role` nunca en el frontend ni en el repo.
- [ ] Triggers impiden auto-promoción a superadmin y auto-reactivación de tenant.
- [ ] Un tenant suspendido no puede escribir ventas aunque tenga la app abierta.

### Impresión y PWA
- [ ] La plantilla imprime solo Bs y el desglose fiscal completo.
- [ ] 58/80/carta cambian ancho, fuente y saltos sin cortar totales.
- [ ] `--kiosk-printing` documentado para Windows.
- [ ] Manifest, íconos y service worker funcionan instalados.
- [ ] En teléfono se puede cobrar, imprimir/compartir y exportar.

## Cómo reportar

- Primero el veredicto (aprobado / con hallazgos críticos).
- Luego una tabla: severidad, archivo:línea, problema, corrección aplicada.
- Cierra con las pruebas ejecutadas (`npm run build`, cálculo manual, prueba offline) y lo que falta probar en dispositivo real.
- No inventes resultados: si no pudiste probar algo, dilo.
