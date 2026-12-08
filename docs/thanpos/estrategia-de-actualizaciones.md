# Estrategia de actualizaciones seguras

## Reglas
1. Solo migraciones aditivas/versionadas (no editar schema productivo a mano sin control).
2. No borrar columnas/tablas usadas por versiones anteriores.
3. No recalcular ventas históricas.
4. No cambiar defaults de tenants existentes.
5. Compatibilidad backward de RPCs (nuevos params opcionales).
6. Expandir-migrar-contraer para cambios estructurales.
7. Backups verificados antes de prod.
8. Rollback plan por migración.
9. Pruebas en staging con datos tipo producción.
10. Despliegue gradual/canary cuando sea posible.

## PWA
- Añadir banner de actualización.
- Evitar mezcla de versiones durante sesión de cobro.
