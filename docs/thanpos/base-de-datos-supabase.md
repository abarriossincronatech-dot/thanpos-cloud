# Base de datos Supabase

## Tablas
users, tenants, tenant_members, tenant_devices, products, customers, exchange_rates, invoice_settings, cash_sessions, cash_movements, sales, sale_items, sale_payments, tenant_counters, invoice_blocks, audit_logs.

## Funciones
is_superadmin, is_member, is_tenant_writable, tenant_of, next_counter, reserve_invoice_block, create_tenant, register_device, create_sale, void_sale, handle_new_user, guard_user_privileges, guard_tenant_privileges.

## RLS
Habilitado en todas. Aislamiento por tenant_id + membresía. Escritura condicionada a tenant activo. Superadmin con acceso global controlado.

## Realtime
tenants, products, sales, sale_items, tenant_devices.

## Nota
No se verificó DB productiva real; comparar contra este schema antes de cambios.
