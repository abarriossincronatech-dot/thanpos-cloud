# Autenticación y seguridad

## Auth
- Supabase Auth email/password (`src/lib/auth.tsx`).
- Perfil en `public.users`; trigger `handle_new_user`.
- Sesión persistida en localStorage (`thanpos-cloud-auth`).

## Multi-tenant
- Tenant = `tenants`; membresía = `tenant_members`; rol owner/admin/cashier.
- Aislamiento por RLS `is_member(tenant_id)` y `tenant_id` en consultas.

## Controles
- `guard_user_privileges`: protege `is_superadmin`.
- `guard_tenant_privileges`: protege status/plan/device_limit.
- `register_device` aplica límite.
- Realtime en `tenants` bloquea UI al suspender.

## Riesgos
- Grants amplios a authenticated mitigados por RLS (verificar en DB real).
- `sales` update policy permisiva para miembros writable.
- Dispositivo revocado no bloquea RPCs por sí mismo.
