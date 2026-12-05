-- =====================================================================
-- ThanPos Cloud · Esquema Supabase (PostgreSQL)
-- Multi-tenant · RLS · Realtime · Bloqueo por suspensión · Venta atómica
-- Ejecutar completo en Supabase → SQL Editor → New query → Run
-- =====================================================================

create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────────────
-- 1. PERFILES DE USUARIO (1:1 con auth.users)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default 'Usuario',
  is_superadmin boolean not null default false,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 2. NEGOCIOS (TENANTS)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  rif text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  status text not null default 'active' check (status in ('active','past_due','suspended')),
  plan text not null default 'Básico',
  device_limit integer not null default 3 check (device_limit between 1 and 100),
  theme_color text not null default '#2F80FF',
  tax_rate numeric(5,2) not null default 16,
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 3. MIEMBROS DEL NEGOCIO
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.tenant_members (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','cashier')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

-- ─────────────────────────────────────────────────────────────────────
-- 4. EQUIPOS / DISPOSITIVOS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.tenant_devices (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  device_name text not null default 'Equipo',
  platform text not null default '',
  browser text not null default '',
  user_agent text not null default '',
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now(),
  revoked boolean not null default false
);

-- ─────────────────────────────────────────────────────────────────────
-- 5. PRODUCTOS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  sku text,
  barcode text,
  category text not null default 'Abarrotes',
  price_usd numeric(14,4) not null default 0 check (price_usd >= 0),
  cost_usd numeric(14,4) not null default 0 check (cost_usd >= 0),
  tax_type text not null default 'G' check (tax_type in ('G','E')),
  unit text not null default 'un',
  stock numeric(14,3) not null default 0,
  min_stock numeric(14,3) not null default 0,
  image_url text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 6. CLIENTES (crédito / fiado)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  name text not null,
  rif text,
  phone text,
  address text,
  credit_limit_usd numeric(14,2) not null default 0,
  balance_usd numeric(14,2) not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 7. TASAS DE CAMBIO
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.exchange_rates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  rate numeric(18,4) not null check (rate > 0),
  source text not null default 'Manual',
  effective_date date not null default current_date,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- ─────────────────────────────────────────────────────────────────────
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.invoice_settings (
  tenant_id uuid primary key references public.tenants(id) on delete cascade,
  business_name text not null default '',
  rif text not null default '',
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  invoice_title text not null default 'FACTURA',
  invoice_prefix text not null default 'F-',
  header_note text not null default '',
  footer text not null default 'Gracias por su compra.',
  cashier_label text not null default 'Cajero',
  show_logo boolean not null default false,
  show_rif boolean not null default true,
  show_address boolean not null default true,
  show_phone boolean not null default true,
  show_customer boolean not null default true,
  show_cashier boolean not null default true,
  show_rate boolean not null default true,
  show_tax_breakdown boolean not null default true,
  show_payments boolean not null default true,
  show_change boolean not null default true,
  show_footer boolean not null default true,
  paper_width text not null default '80' check (paper_width in ('58','80','letter')),
  accent_color text not null default '#2F80FF',
  logo_url text,
  updated_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 9. CAJA
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  opened_by uuid references public.users(id),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  opening_usd numeric(14,2) not null default 0,
  opening_bs numeric(14,2) not null default 0,
  declared_usd numeric(14,2),
  declared_bs numeric(14,2),
  closing_usd numeric(14,2),
  closing_bs numeric(14,2),
  status text not null default 'abierta' check (status in ('abierta','cerrada')),
  notes text
);

create table if not exists public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  session_id uuid not null references public.cash_sessions(id) on delete cascade,
  type text not null check (type in ('gasto','retiro','entrada')),
  currency text not null check (currency in ('USD','VES')),
  amount numeric(14,2) not null check (amount >= 0),
  description text not null default '',
  created_by uuid references public.users(id),
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 10. VENTAS
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  invoice_number bigint not null,
  invoice_code text not null,
  customer_id uuid references public.customers(id) on delete set null,
  customer_name text not null default 'Consumidor final',
  customer_rif text,
  rate numeric(18,4) not null check (rate > 0),
  subtotal_bs numeric(16,2) not null default 0,
  exempt_bs numeric(16,2) not null default 0,
  taxable_bs numeric(16,2) not null default 0,
  tax_bs numeric(16,2) not null default 0,
  discount_bs numeric(16,2) not null default 0,
  total_bs numeric(16,2) not null default 0,
  total_usd numeric(16,2) not null default 0,
  paid_usd numeric(16,2) not null default 0,
  change_bs numeric(16,2) not null default 0,
  status text not null default 'completada' check (status in ('completada','anulada')),
  cashier_name text not null default '',
  note text,
  created_by uuid references public.users(id),
  created_at timestamptz not null default now(),
  client_uuid uuid,
  offline_created boolean not null default false,
  synced_at timestamptz,
  unique (tenant_id, invoice_number)
);

create unique index if not exists idx_sales_client_uuid
  on public.sales(tenant_id, client_uuid) where client_uuid is not null;

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  name text not null,
  sku text,
  qty numeric(14,3) not null check (qty > 0),
  unit text not null default 'un',
  unit_price_usd numeric(14,4) not null default 0,
  unit_price_bs numeric(16,2) not null default 0,
  tax_type text not null check (tax_type in ('G','E')),
  discount_usd numeric(14,2) not null default 0,
  discount_bs numeric(16,2) not null default 0,
  subtotal_bs numeric(16,2) not null default 0,
  tax_bs numeric(16,2) not null default 0,
  total_bs numeric(16,2) not null default 0,
  cost_usd numeric(14,4) not null default 0,
  total_usd numeric(16,2) not null default 0
);

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  method text not null,
  currency text not null check (currency in ('USD','VES')),
  amount numeric(16,2) not null check (amount >= 0),
  amount_usd numeric(16,2) not null default 0,
  amount_bs numeric(16,2) not null default 0,
  reference text,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 11. CONTADORES (correlativos por negocio)
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.tenant_counters (
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  counter_name text not null,
  value bigint not null default 0,
  primary key (tenant_id, counter_name)
);

-- Bloques de correlativos reservados para vender sin internet.
-- El servidor nunca entrega un número que ya esté dentro de un bloque.
create table if not exists public.invoice_blocks (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  device_id uuid references public.tenant_devices(id) on delete set null,
  start_number bigint not null,
  end_number bigint not null,
  created_at timestamptz not null default now(),
  check (end_number >= start_number)
);

-- ─────────────────────────────────────────────────────────────────────
-- 12. AUDITORÁA
-- ─────────────────────────────────────────────────────────────────────
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references public.tenants(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  user_name text not null default '',
  action text not null,
  entity text not null,
  entity_id text,
  detail text,
  created_at timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────
-- 13. ÁNDICES
-- ─────────────────────────────────────────────────────────────────────
create index if not exists idx_members_user on public.tenant_members(user_id) where active;
create index if not exists idx_members_tenant on public.tenant_members(tenant_id);
create index if not exists idx_devices_tenant on public.tenant_devices(tenant_id, last_seen desc);
create index if not exists idx_devices_active on public.tenant_devices(tenant_id) where not revoked;
create index if not exists idx_products_tenant on public.products(tenant_id, active, name);
create index if not exists idx_products_barcode on public.products(tenant_id, barcode);
create index if not exists idx_customers_tenant on public.customers(tenant_id, active);
create index if not exists idx_rates_tenant on public.exchange_rates(tenant_id, is_active, created_at desc);
create index if not exists idx_sales_tenant_date on public.sales(tenant_id, created_at desc);
create index if not exists idx_sales_tenant_status on public.sales(tenant_id, status);
create index if not exists idx_sale_items_sale on public.sale_items(sale_id);
create index if not exists idx_sale_items_tenant on public.sale_items(tenant_id);
create index if not exists idx_payments_sale on public.sale_payments(sale_id);
create index if not exists idx_payments_tenant on public.sale_payments(tenant_id);
create index if not exists idx_cash_tenant on public.cash_sessions(tenant_id, status, opened_at desc);
create index if not exists idx_audit_tenant on public.audit_logs(tenant_id, created_at desc);
create index if not exists idx_invoice_blocks_tenant on public.invoice_blocks(tenant_id, start_number);

-- ─────────────────────────────────────────────────────────────────────
-- 14. FUNCIONES AUXILIARES (SECURITY DEFINER, evitan recursión de RLS)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.is_superadmin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select is_superadmin from public.users where id = auth.uid()), false);
$$;

create or replace function public.is_member(p_tenant uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = p_tenant and m.user_id = auth.uid() and m.active
  ) or public.is_superadmin();
$$;

create or replace function public.is_tenant_writable(p_tenant uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tenants t
    where t.id = p_tenant and t.status = 'active'
  );
$$;

create or replace function public.tenant_of(p_user uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select tenant_id from public.tenant_members
  where user_id = p_user and active
  order by created_at asc limit 1;
$$;

create or replace function public.next_counter(p_tenant uuid, p_name text)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare v_value bigint;
begin
  insert into public.tenant_counters(tenant_id, counter_name, value)
  values (p_tenant, p_name, 1)
  on conflict (tenant_id, counter_name)
  do update set value = public.tenant_counters.value + 1
  returning value into v_value;
  return v_value;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 14b. RESERVAR BLOQUE DE CORRELATIVOS (para vender sin internet)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.reserve_invoice_block(p_size integer default 100, p_device_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_tenant uuid := public.tenant_of(auth.uid());
  v_status text;
  v_size integer := greatest(1, least(coalesce(p_size, 100), 1000));
  v_end bigint;
  v_start bigint;
begin
  if v_tenant is null then raise exception 'not_member'; end if;
  select status into v_status from public.tenants where id = v_tenant;
  if v_status <> 'active' then raise exception 'tenant_suspended'; end if;
  if p_device_id is not null and not exists (
    select 1 from public.tenant_devices where id = p_device_id and tenant_id = v_tenant and not revoked
  ) then
    raise exception 'device_not_found';
  end if;

  insert into public.tenant_counters(tenant_id, counter_name, value)
  values (v_tenant, 'invoice', 0)
  on conflict (tenant_id, counter_name) do nothing;

  update public.tenant_counters
  set value = value + v_size
  where tenant_id = v_tenant and counter_name = 'invoice'
  returning value into v_end;

  v_start := v_end - v_size + 1;

  insert into public.invoice_blocks(tenant_id, device_id, start_number, end_number)
  values (v_tenant, p_device_id, v_start, v_end);

  return jsonb_build_object('start_number', v_start, 'end_number', v_end);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 15. CREAR NEGOCIO (bootstrap transaccional)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.create_tenant(
  p_name text,
  p_slug text,
  p_rif text,
  p_address text,
  p_phone text,
  p_email text,
  p_initial_rate numeric,
  p_seed_catalog boolean default true
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_tenant uuid;
  v_slug text := lower(regexp_replace(coalesce(p_slug, ''), '[^a-zA-Z0-9-]', '-', 'g'));
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'name_required'; end if;
  if exists (select 1 from public.tenants where slug = v_slug) then raise exception 'slug_taken'; end if;

  insert into public.users(id, email, full_name)
  values (v_user, coalesce(auth.jwt() ->> 'email', ''), coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', split_part(coalesce(auth.jwt() ->> 'email','usuario'), '@', 1)))
  on conflict (id) do nothing;

  insert into public.tenants(name, slug, rif, address, phone, email, status, theme_color, tax_rate)
  values (p_name, v_slug, coalesce(p_rif,''), coalesce(p_address,''), coalesce(p_phone,''), coalesce(p_email,''), 'active', '#2F80FF', 16)
  returning id into v_tenant;

  insert into public.tenant_members(tenant_id, user_id, role, active)
  values (v_tenant, v_user, 'owner', true);

  insert into public.invoice_settings(tenant_id, business_name, rif, address, phone, email)
  values (v_tenant, p_name, coalesce(p_rif,''), coalesce(p_address,''), coalesce(p_phone,''), coalesce(p_email,''));

  insert into public.exchange_rates(tenant_id, rate, source)
  values (v_tenant, greatest(coalesce(p_initial_rate, 1), 0.0001), 'Inicial');

  insert into public.tenant_counters(tenant_id, counter_name, value)
  values (v_tenant, 'invoice', 0)
  on conflict do nothing;

  if p_seed_catalog then
    insert into public.products(tenant_id, name, sku, category, price_usd, cost_usd, tax_type, unit, stock, min_stock)
    values
      (v_tenant, 'Harina P.A.N. 1 kg', 'PAN-1KG', 'Granos', 1.20, 0.95, 'E', 'un', 24, 6),
      (v_tenant, 'Arroz Blanco 1 kg', 'ARR-1KG', 'Granos', 1.15, 0.90, 'E', 'un', 30, 8),
      (v_tenant, 'Aceite Vegetal 1 L', 'ACE-1L', 'Abarrotes', 2.10, 1.70, 'G', 'un', 18, 5),
      (v_tenant, 'Azúcar Refinada 1 kg', 'AZU-1KG', 'Granos', 1.05, 0.80, 'E', 'un', 20, 6),
      (v_tenant, 'Pasta Larga 500 g', 'PAS-500', 'Granos', 1.30, 1.00, 'E', 'un', 26, 8),
      (v_tenant, 'Café Molido 250 g', 'CAF-250', 'Abarrotes', 2.40, 1.90, 'E', 'un', 15, 4),
      (v_tenant, 'Leche Completa 1 L', 'LEC-1L', 'Lácteos', 1.80, 1.45, 'E', 'un', 16, 5),
      (v_tenant, 'Queso Blanco 500 g', 'QUE-500', 'Lácteos', 3.50, 2.90, 'E', 'un', 10, 3),
      (v_tenant, 'Jabón en Polvo 1 kg', 'JAB-1KG', 'Limpieza', 2.60, 2.05, 'G', 'un', 12, 4),
      (v_tenant, 'Papel Higiénico 4 rollos', 'PAP-4R', 'Limpieza', 2.20, 1.70, 'G', 'paq', 14, 4),
      (v_tenant, 'Refresco 2 L', 'REF-2L', 'Bebidas', 2.00, 1.55, 'G', 'un', 22, 6),
      (v_tenant, 'Agua Mineral 5 L', 'AGU-5L', 'Bebidas', 1.50, 1.10, 'G', 'un', 20, 6);
  end if;

  insert into public.audit_logs(tenant_id, user_id, user_name, action, entity, detail)
  values (v_tenant, v_user, coalesce(auth.jwt() ->> 'email',''), 'crear_negocio', 'tenants', p_name);

  return v_tenant;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 16. REGISTRO DE EQUIPO CON LÁMITE
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.register_device(
  p_device_name text,
  p_platform text,
  p_browser text,
  p_user_agent text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_tenant uuid := public.tenant_of(auth.uid());
  v_limit integer;
  v_status text;
  v_count integer;
  v_device uuid;
begin
  if v_tenant is null then raise exception 'not_member'; end if;
  select status, device_limit into v_status, v_limit from public.tenants where id = v_tenant;
  if v_status = 'suspended' then raise exception 'tenant_suspended'; end if;

  select count(*) into v_count from public.tenant_devices
  where tenant_id = v_tenant and not revoked;

  if v_count >= v_limit then raise exception 'device_limit'; end if;

  insert into public.tenant_devices(tenant_id, user_id, device_name, platform, browser, user_agent)
  values (v_tenant, auth.uid(), coalesce(p_device_name,'Equipo'), coalesce(p_platform,''), coalesce(p_browser,''), left(coalesce(p_user_agent,''),500))
  returning id into v_device;

  return v_device;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- ─────────────────────────────────────────────────────────────────────
-- ─────────────────────────────────────────────────────────────────────
drop function if exists public.create_sale(jsonb, jsonb, numeric, uuid, text, text);

create or replace function public.create_sale(
  p_items jsonb,
  p_payments jsonb,
  p_rate numeric,
  p_customer_id uuid default null,
  p_note text default null,
  p_cashier_name text default '',
  p_client_uuid uuid default null,
  p_invoice_number bigint default null,
  p_created_at timestamptz default null,
  p_offline boolean default false
)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_tenant uuid := public.tenant_of(auth.uid());
  v_status text;
  v_tax_rate numeric;
  v_prefix text;
  v_number bigint;
  v_code text;
  v_existing public.sales%rowtype;
  v_sale uuid;
  v_item jsonb;
  v_pay jsonb;
  v_product record;
  v_qty numeric;
  v_disc numeric;
  v_unit_usd numeric;
  v_unit_bs numeric;
  v_gross_bs numeric;
  v_net_bs numeric;
  v_tax_bs numeric;
  v_subtotal numeric := 0;
  v_exempt numeric := 0;
  v_taxable numeric := 0;
  v_discount_total numeric := 0;
  v_tax_total numeric := 0;
  v_total numeric := 0;
  v_paid_bs numeric := 0;
  v_paid_usd numeric := 0;
  v_amount_usd numeric;
  v_amount_bs numeric;
  v_customer_name text := 'Consumidor final';
  v_customer_rif text := null;
  v_change numeric;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if v_tenant is null then raise exception 'not_member'; end if;

  select status, tax_rate into v_status, v_tax_rate from public.tenants where id = v_tenant;
  if v_status <> 'active' then raise exception 'tenant_suspended'; end if;
  if coalesce(p_rate, 0) <= 0 then raise exception 'rate_required'; end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'empty_cart'; end if;

  -- Idempotencia: si esta venta offline ya se sincronizó, devolver la existente.
  if p_client_uuid is not null then
    select * into v_existing from public.sales
    where tenant_id = v_tenant and client_uuid = p_client_uuid;
    if found then
      return jsonb_build_object(
        'id', v_existing.id,
        'invoice_number', v_existing.invoice_number,
        'invoice_code', v_existing.invoice_code,
        'subtotal_bs', v_existing.subtotal_bs,
        'exempt_bs', v_existing.exempt_bs,
        'taxable_bs', v_existing.taxable_bs,
        'tax_bs', v_existing.tax_bs,
        'discount_bs', v_existing.discount_bs,
        'total_bs', v_existing.total_bs,
        'total_usd', v_existing.total_usd,
        'paid_usd', v_existing.paid_usd,
        'change_bs', v_existing.change_bs,
        'already_synced', true
      );
    end if;
  end if;

  select invoice_prefix into v_prefix from public.invoice_settings where tenant_id = v_tenant;
  v_prefix := coalesce(nullif(v_prefix, ''), 'F-');

  if p_invoice_number is not null then
    if not exists (
      select 1 from public.invoice_blocks b
      where b.tenant_id = v_tenant
        and p_invoice_number between b.start_number and b.end_number
    ) then
      raise exception 'invoice_not_reserved';
    end if;
    if exists (
      select 1 from public.sales s
      where s.tenant_id = v_tenant and s.invoice_number = p_invoice_number
    ) then
      raise exception 'invoice_duplicate';
    end if;
    v_number := p_invoice_number;
  else
    v_number := public.next_counter(v_tenant, 'invoice');
  end if;
  v_code := v_prefix || lpad(v_number::text, 6, '0');

  if p_customer_id is not null then
    select name, rif into v_customer_name, v_customer_rif
    from public.customers where id = p_customer_id and tenant_id = v_tenant;
  end if;

  -- Cabecera provisional (totales se actualizan al final)
  insert into public.sales(
    tenant_id, invoice_number, invoice_code, customer_id, customer_name, customer_rif,
    rate, status, cashier_name, note, created_by, client_uuid, offline_created, synced_at, created_at
  ) values (
    v_tenant, v_number, v_code, p_customer_id, coalesce(v_customer_name,'Consumidor final'), v_customer_rif,
    p_rate, 'completada', coalesce(p_cashier_name,''), p_note, v_user, p_client_uuid,
    coalesce(p_offline, false), case when p_offline then now() else null end,
    coalesce(p_created_at, now())
  ) returning id into v_sale;

  -- Renglones
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'qty')::numeric, 0);
    if v_qty <= 0 then continue; end if;
    select id, name, sku, price_usd, cost_usd, tax_type, unit, stock
      into v_product
      from public.products
      where id = (v_item->>'product_id')::uuid and tenant_id = v_tenant and active;
    if not found then raise exception 'product_not_found'; end if;

    v_unit_usd := round(v_product.price_usd, 4);
    v_unit_bs := round(v_unit_usd * p_rate, 2);
    v_gross_bs := round(v_unit_bs * v_qty, 2);
    v_disc := least(v_gross_bs, greatest(coalesce((v_item->>'discount_bs')::numeric, 0), 0));
    v_net_bs := round(v_gross_bs - v_disc, 2);

    if v_product.tax_type = 'G' then
      v_taxable := v_taxable + v_net_bs;
      v_tax_bs := round(v_net_bs * v_tax_rate / 100, 2);
      v_tax_total := v_tax_total + v_tax_bs;
    else
      v_exempt := v_exempt + v_net_bs;
      v_tax_bs := 0;
    end if;

    v_subtotal := v_subtotal + v_net_bs;
    v_discount_total := v_discount_total + v_disc;

    insert into public.sale_items(
      sale_id, tenant_id, product_id, name, sku, qty, unit,
      unit_price_usd, unit_price_bs, tax_type, discount_usd, discount_bs,
      subtotal_bs, tax_bs, total_bs, cost_usd, total_usd
    ) values (
      v_sale, v_tenant, v_product.id, v_product.name, v_product.sku, v_qty, v_product.unit,
      v_unit_usd, v_unit_bs, v_product.tax_type, round(v_disc / p_rate, 2), v_disc,
      v_net_bs, v_tax_bs, v_net_bs, v_product.cost_usd, round(v_net_bs / p_rate, 2)
    );

    if v_product.stock > 0 then
      update public.products set stock = greatest(stock - v_qty, 0), updated_at = now()
      where id = v_product.id;
    end if;
  end loop;

  v_subtotal := round(v_subtotal, 2);
  v_exempt := round(v_exempt, 2);
  v_taxable := round(v_taxable, 2);
  v_tax_total := round(v_tax_total, 2);
  v_discount_total := round(v_discount_total, 2);
  v_total := round(v_subtotal + v_tax_total, 2);

  -- Pagos
  for v_pay in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if coalesce((v_pay->>'amount')::numeric, 0) <= 0 then continue; end if;
    if (v_pay->>'currency') = 'USD' then
      v_amount_usd := round((v_pay->>'amount')::numeric, 2);
      v_amount_bs := round(v_amount_usd * p_rate, 2);
    else
      v_amount_bs := round((v_pay->>'amount')::numeric, 2);
      v_amount_usd := round(v_amount_bs / p_rate, 2);
    end if;
    v_paid_bs := v_paid_bs + v_amount_bs;
    v_paid_usd := v_paid_usd + v_amount_usd;

    insert into public.sale_payments(sale_id, tenant_id, method, currency, amount, amount_usd, amount_bs, reference)
    values (v_sale, v_tenant, v_pay->>'method', v_pay->>'currency', (v_pay->>'amount')::numeric, v_amount_usd, v_amount_bs, v_pay->>'reference');

    if v_pay->>'method' = 'credito' and p_customer_id is not null then
      update public.customers set balance_usd = balance_usd + v_amount_usd where id = p_customer_id;
    end if;
  end loop;

  v_paid_bs := round(v_paid_bs, 2);
  v_paid_usd := round(v_paid_usd, 2);
  v_change := round(greatest(v_paid_bs - v_total, 0), 2);

  update public.sales set
    subtotal_bs = v_subtotal,
    exempt_bs = v_exempt,
    taxable_bs = v_taxable,
    tax_bs = v_tax_total,
    discount_bs = v_discount_total,
    total_bs = v_total,
    total_usd = round(v_total / p_rate, 2),
    paid_usd = v_paid_usd,
    change_bs = v_change
  where id = v_sale;

  insert into public.audit_logs(tenant_id, user_id, user_name, action, entity, entity_id, detail)
  values (v_tenant, v_user, coalesce(p_cashier_name,''), 'venta', 'sales', v_sale::text, v_code);

  return jsonb_build_object(
    'id', v_sale,
    'invoice_number', v_number,
    'invoice_code', v_code,
    'subtotal_bs', v_subtotal,
    'exempt_bs', v_exempt,
    'taxable_bs', v_taxable,
    'tax_bs', v_tax_total,
    'discount_bs', v_discount_total,
    'total_bs', v_total,
    'total_usd', round(v_total / p_rate, 2),
    'paid_usd', v_paid_usd,
    'change_bs', v_change
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 18. ANULAR VENTA (superadmin o dueño)
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.void_sale(p_sale uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_tenant uuid; v_status text; v_role text;
begin
  select tenant_id into v_tenant from public.sales where id = p_sale;
  if v_tenant is null then raise exception 'sale_not_found'; end if;
  if not public.is_member(v_tenant) then raise exception 'not_member'; end if;
  if not public.is_superadmin() then
    select role into v_role from public.tenant_members where tenant_id = v_tenant and user_id = auth.uid();
    if v_role not in ('owner','admin') then raise exception 'not_allowed'; end if;
  end if;
  select status into v_status from public.tenants where id = v_tenant;
  if v_status <> 'active' then raise exception 'tenant_suspended'; end if;
  update public.sales set status = 'anulada' where id = p_sale;
  insert into public.audit_logs(tenant_id, user_id, action, entity, entity_id)
  values (v_tenant, auth.uid(), 'anular_venta', 'sales', p_sale::text);
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 19. PERFIL AUTOMÁTICO AL REGISTRARSE
-- ─────────────────────────────────────────────────────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.users(id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(coalesce(new.email,'usuario'), '@', 1))
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────────────
-- 19b. PERFILES EXISTENTES Y PROTECCIONES DE PRIVILEGIOS
-- ─────────────────────────────────────────────────────────────────────
-- Perfiles para usuarios que ya existían antes de ejecutar este esquema.
insert into public.users(id, email, full_name)
select id, coalesce(email, ''), coalesce(raw_user_meta_data ->> 'full_name', split_part(coalesce(email, 'Usuario'), '@', 1))
from auth.users
on conflict (id) do nothing;

-- Un usuario normal no puede ascenderse a superadmin ni tocar ese campo.
create or replace function public.guard_user_privileges()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.is_superadmin is distinct from old.is_superadmin
     and auth.uid() is not null
     and auth.role() <> 'service_role'
     and not public.is_superadmin() then
    raise exception 'not_allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_user_privileges on public.users;
create trigger guard_user_privileges
  before update on public.users
  for each row execute function public.guard_user_privileges();

-- El dueño del negocio no puede reactivarse ni ampliar su propio plan/límite.
create or replace function public.guard_tenant_privileges()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null
     and auth.role() <> 'service_role'
     and not public.is_superadmin()
     and (new.status is distinct from old.status
       or new.plan is distinct from old.plan
       or new.device_limit is distinct from old.device_limit) then
    raise exception 'not_allowed';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_tenant_privileges on public.tenants;
create trigger guard_tenant_privileges
  before update on public.tenants
  for each row execute function public.guard_tenant_privileges();

-- ─────────────────────────────────────────────────────────────────────
-- 20. ROW LEVEL SECURITY
-- ─────────────────────────────────────────────────────────────────────
alter table public.users enable row level security;
alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.tenant_devices enable row level security;
alter table public.products enable row level security;
alter table public.customers enable row level security;
alter table public.exchange_rates enable row level security;
alter table public.invoice_settings enable row level security;
alter table public.cash_sessions enable row level security;
alter table public.cash_movements enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.sale_payments enable row level security;
alter table public.tenant_counters enable row level security;
alter table public.invoice_blocks enable row level security;
alter table public.audit_logs enable row level security;

-- users
drop policy if exists users_select on public.users;
create policy users_select on public.users for select
  using (id = auth.uid() or public.is_superadmin());
drop policy if exists users_update on public.users;
create policy users_update on public.users for update
  using (id = auth.uid() or public.is_superadmin())
  with check (id = auth.uid() or public.is_superadmin());

-- tenants
drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants for select
  using (public.is_superadmin() or public.is_member(id));
drop policy if exists tenants_update on public.tenants;
create policy tenants_update on public.tenants for update
  using (public.is_superadmin() or exists (
    select 1 from public.tenant_members m
    where m.tenant_id = tenants.id and m.user_id = auth.uid() and m.active and m.role in ('owner','admin')
  ))
  with check (public.is_superadmin() or public.is_member(id));

-- tenant_members
drop policy if exists members_select on public.tenant_members;
create policy members_select on public.tenant_members for select
  using (public.is_superadmin() or public.is_member(tenant_id));
drop policy if exists members_write on public.tenant_members;
create policy members_write on public.tenant_members for all
  using (public.is_superadmin())
  with check (public.is_superadmin());

-- tenant_devices
drop policy if exists devices_select on public.tenant_devices;
create policy devices_select on public.tenant_devices for select
  using (public.is_member(tenant_id) or public.is_superadmin());
drop policy if exists devices_write on public.tenant_devices;
create policy devices_write on public.tenant_devices for update
  using (public.is_member(tenant_id) or public.is_superadmin())
  with check (public.is_member(tenant_id) or public.is_superadmin());

-- products
drop policy if exists products_select on public.products;
create policy products_select on public.products for select
  using (public.is_member(tenant_id));
drop policy if exists products_insert on public.products;
create policy products_insert on public.products for insert
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));
drop policy if exists products_update on public.products;
create policy products_update on public.products for update
  using (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));
drop policy if exists products_delete on public.products;
create policy products_delete on public.products for delete
  using (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- customers
drop policy if exists customers_all on public.customers;
create policy customers_all on public.customers for all
  using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- exchange_rates
drop policy if exists rates_all on public.exchange_rates;
create policy rates_all on public.exchange_rates for all
  using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- invoice_settings
drop policy if exists invoice_settings_all on public.invoice_settings;
create policy invoice_settings_all on public.invoice_settings for all
  using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- cash_sessions
drop policy if exists cash_sessions_all on public.cash_sessions;
create policy cash_sessions_all on public.cash_sessions for all
  using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- cash_movements
drop policy if exists cash_movements_all on public.cash_movements;
create policy cash_movements_all on public.cash_movements for all
  using (public.is_member(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- sales (lectura para miembros; escritura solo vía RPC)
drop policy if exists sales_select on public.sales;
create policy sales_select on public.sales for select
  using (public.is_member(tenant_id) or public.is_superadmin());
drop policy if exists sales_write on public.sales;
create policy sales_write on public.sales for update
  using (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id))
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- sale_items
drop policy if exists sale_items_select on public.sale_items;
create policy sale_items_select on public.sale_items for select
  using (public.is_member(tenant_id));

-- sale_payments
drop policy if exists sale_payments_select on public.sale_payments;
create policy sale_payments_select on public.sale_payments for select
  using (public.is_member(tenant_id));

-- tenant_counters
drop policy if exists counters_select on public.tenant_counters;
create policy counters_select on public.tenant_counters for select
  using (public.is_member(tenant_id));

-- invoice_blocks (solo lectura para miembros; se crean vía RPC)
drop policy if exists blocks_select on public.invoice_blocks;
create policy blocks_select on public.invoice_blocks for select
  using (public.is_member(tenant_id));

-- audit_logs
drop policy if exists audit_select on public.audit_logs;
create policy audit_select on public.audit_logs for select
  using (public.is_member(tenant_id) or public.is_superadmin());
drop policy if exists audit_insert on public.audit_logs;
create policy audit_insert on public.audit_logs for insert
  with check (public.is_member(tenant_id) and public.is_tenant_writable(tenant_id));

-- ─────────────────────────────────────────────────────────────────────
-- 21. PERMISOS
-- ─────────────────────────────────────────────────────────────────────
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on function public.create_tenant(text,text,text,text,text,text,numeric,boolean) to authenticated;
grant execute on function public.register_device(text,text,text,text) to authenticated;
grant execute on function public.create_sale(jsonb,jsonb,numeric,uuid,text,text,uuid,bigint,timestamptz,boolean) to authenticated;
grant execute on function public.reserve_invoice_block(integer,uuid) to authenticated;
grant execute on function public.void_sale(uuid) to authenticated;
grant execute on function public.is_superadmin() to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.is_tenant_writable(uuid) to authenticated;
grant execute on function public.tenant_of(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────
-- 22. REALTIME
-- ─────────────────────────────────────────────────────────────────────
do $$
begin
  begin
    alter publication supabase_realtime add table public.tenants;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.products;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.sales;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.sale_items;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.tenant_devices;
  exception when duplicate_object then null;
  end;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────
-- 23. MARCAR SUPERADMIN (edita el correo antes de ejecutar)
-- ─────────────────────────────────────────────────────────────────────
-- update public.users set is_superadmin = true where email = 'TU_CORREO_AQUI';
