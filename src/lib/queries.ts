import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from './supabase';
import { cacheBundle, readBundle } from './offline';
import type {
  AuditLog,
  CashMovement,
  CashSession,
  Customer,
  ExchangeRate,
  InvoiceSettings,
  Product,
  Sale,
  Tenant,
  TenantDevice,
  TenantOverview,
} from './types';
import { todayISO } from './utils';

export function useProducts(tenantId: string | undefined, includeInactive = false) {
  return useQuery({
    queryKey: ['products', tenantId, includeInactive],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      try {
        let query = supabase.from('products').select('*').eq('tenant_id', tenantId!).order('name');
        if (!includeInactive) query = query.eq('active', true);
        const { data, error } = await query;
        if (error) throw error;
        const products = (data ?? []) as Product[];
        if (!includeInactive) await cacheBundle({ products }, tenantId!);
        return products;
      } catch (error) {
        const bundle = await readBundle(tenantId!);
        if (bundle?.products?.length) {
          return includeInactive ? bundle.products : bundle.products.filter((product) => product.active);
        }
        throw error;
      }
    },
  });
}

export function useCustomers(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['customers', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from('customers')
          .select('*')
          .eq('tenant_id', tenantId!)
          .eq('active', true)
          .order('name');
        if (error) throw error;
        const customers = (data ?? []) as Customer[];
        await cacheBundle({ customers }, tenantId!);
        return customers;
      } catch (error) {
        const bundle = await readBundle(tenantId!);
        if (bundle?.customers?.length) return bundle.customers;
        throw error;
      }
    },
  });
}

export function useSales(tenantId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['sales', tenantId, from, to],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const start = new Date(from + 'T00:00:00').toISOString();
      const end = new Date(to + 'T23:59:59.999').toISOString();
      const { data, error } = await supabase
        .from('sales')
        .select('*, sale_payments(*)')
        .eq('tenant_id', tenantId!)
        .gte('created_at', start)
        .lte('created_at', end)
        .order('created_at', { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as Sale[];
    },
  });
}

export function useSalesDetailed(tenantId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: ['sales-detailed', tenantId, from, to],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const start = new Date(from + 'T00:00:00').toISOString();
      const end = new Date(to + 'T23:59:59.999').toISOString();
      const { data, error } = await supabase
        .from('sales')
        .select('*, sale_items(*), sale_payments(*)')
        .eq('tenant_id', tenantId!)
        .gte('created_at', start)
        .lte('created_at', end)
        .order('created_at', { ascending: true })
        .limit(5000);
      if (error) throw error;
      return (data ?? []) as Sale[];
    },
  });
}

export function useRecentSales(tenantId: string | undefined, limit = 8) {
  return useQuery({
    queryKey: ['sales-recent', tenantId, limit],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sales')
        .select('*')
        .eq('tenant_id', tenantId!)
        .eq('status', 'completada')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (error) throw error;
      return (data ?? []) as Sale[];
    },
  });
}

export function useSale(saleId: string | null) {
  return useQuery({
    queryKey: ['sale', saleId],
    enabled: Boolean(saleId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('sales')
        .select('*, sale_items(*), sale_payments(*)')
        .eq('id', saleId!)
        .maybeSingle();
      if (error) throw error;
      return data as Sale | null;
    },
  });
}

export function useActiveRate(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['rate', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      try {
        const { data, error } = await supabase
          .from('exchange_rates')
          .select('*')
          .eq('tenant_id', tenantId!)
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) throw error;
        const rate = data as ExchangeRate | null;
        await cacheBundle({ rate }, tenantId!);
        return rate;
      } catch (error) {
        const bundle = await readBundle(tenantId!);
        if (bundle?.rate) return bundle.rate;
        throw error;
      }
    },
  });
}

export function useRateHistory(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['rates', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exchange_rates')
        .select('*')
        .eq('tenant_id', tenantId!)
        .order('created_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as ExchangeRate[];
    },
  });
}

export function useOpenCashSession(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['cash-session', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_sessions')
        .select('*')
        .eq('tenant_id', tenantId!)
        .eq('status', 'abierta')
        .order('opened_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as CashSession | null;
    },
  });
}

export function useCashSessions(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['cash-sessions', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_sessions')
        .select('*')
        .eq('tenant_id', tenantId!)
        .order('opened_at', { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as CashSession[];
    },
  });
}

export function useCashMovements(sessionId: string | undefined) {
  return useQuery({
    queryKey: ['cash-movements', sessionId],
    enabled: Boolean(sessionId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('cash_movements')
        .select('*')
        .eq('session_id', sessionId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as CashMovement[];
    },
  });
}

export function useDevices(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['devices', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('tenant_devices')
        .select('*')
        .eq('tenant_id', tenantId!)
        .order('last_seen', { ascending: false });
      if (error) throw error;
      return (data ?? []) as TenantDevice[];
    },
    refetchInterval: 60_000,
  });
}

export function useAuditLogs(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['audit', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('audit_logs')
        .select('*')
        .eq('tenant_id', tenantId!)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as AuditLog[];
    },
  });
}

export function useSaveInvoiceSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: Partial<InvoiceSettings> & { tenant_id: string }) => {
      const { error } = await supabase
        .from('invoice_settings')
        .upsert({ ...settings, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
      if (error) throw error;
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['invoice-settings', variables.tenant_id] });
    },
  });
}

export function useInvoiceSettings(tenantId: string | undefined) {
  return useQuery({
    queryKey: ['invoice-settings', tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      try {
        const { data, error } = await supabase.from('invoice_settings').select('*').eq('tenant_id', tenantId!).maybeSingle();
        if (error) throw error;
        const settings = data as InvoiceSettings | null;
        await cacheBundle({ invoiceSettings: settings }, tenantId!);
        return settings;
      } catch (error) {
        const bundle = await readBundle(tenantId!);
        if (bundle) return bundle.invoiceSettings;
        throw error;
      }
    },
  });
}

export function useSuperadminData() {
  return useQuery({
    queryKey: ['superadmin'],
    refetchInterval: 30_000,
    queryFn: async () => {
      const [tenantsResult, membersResult, devicesResult, salesResult] = await Promise.all([
        supabase.from('tenants').select('*').order('created_at', { ascending: false }),
        supabase.from('tenant_members').select('tenant_id,user_id,role'),
        supabase.from('tenant_devices').select('*').order('last_seen', { ascending: false }),
        supabase
          .from('sales')
          .select('tenant_id,total_bs,created_at,status')
          .gte('created_at', new Date(Date.now() - 30 * 86400000).toISOString())
          .limit(5000),
      ]);
      if (tenantsResult.error) throw tenantsResult.error;
      if (membersResult.error) throw membersResult.error;
      if (devicesResult.error) throw devicesResult.error;
      if (salesResult.error) throw salesResult.error;

      const members = membersResult.data ?? [];
      const devices = (devicesResult.data ?? []) as TenantDevice[];
      const sales = salesResult.data ?? [];
      const now = Date.now();
      const overview: TenantOverview[] = (tenantsResult.data as Tenant[]).map((tenant) => {
        const tenantDevices = devices.filter((device) => device.tenant_id === tenant.id);
        const online = tenantDevices.filter((device) => now - new Date(device.last_seen).getTime() < 5 * 60_000 && !device.revoked);
        const tenantSales = sales.filter((sale) => sale.tenant_id === tenant.id && sale.status === 'completada');
        return {
          ...tenant,
          members_count: members.filter((member) => member.tenant_id === tenant.id).length,
          devices_online: online.length,
          devices_total: tenantDevices.filter((device) => !device.revoked).length,
          sales_30d: tenantSales.length,
          revenue_30d_bs: tenantSales.reduce((sum, sale) => sum + Number(sale.total_bs), 0),
          last_activity: tenantDevices[0]?.last_seen ?? null,
        };
      });
      return { tenants: overview, devices };
    },
  });
}

export function useTenantDevicesForSuperadmin() {
  return useQuery({
    queryKey: ['superadmin-devices'],
    queryFn: async () => {
      const { data, error } = await supabase.from('tenant_devices').select('*').order('last_seen', { ascending: false });
      if (error) throw error;
      return (data ?? []) as TenantDevice[];
    },
  });
}

export function useTodayStats(tenantId: string | undefined) {
  const from = todayISO();
  return useSales(tenantId, from, from);
}

export async function fetchOfficialRate(): Promise<{ rate: number; source: string }> {
  const endpoints = [
    { url: 'https://ve.dolarapi.com/v1/dolares/oficial', source: 'DolarAPI · BCV' },
    { url: 'https://bcv.today/api/v1/rate.json', source: 'BCV Today' },
  ];
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint.url, { signal: AbortSignal.timeout(9000) });
      if (!response.ok) continue;
      const json = (await response.json()) as Record<string, unknown>;
      const candidate =
        (json.promedio as number | undefined) ??
        (json.rate as number | undefined) ??
        (json.value as number | undefined) ??
        ((json.data as Record<string, unknown> | undefined)?.promedio as number | undefined) ??
        ((json.data as Record<string, unknown> | undefined)?.rate as number | undefined);
      if (candidate && Number(candidate) > 0) return { rate: Number(candidate), source: endpoint.source };
    } catch {
      // siguiente fuente
    }
  }
  throw new Error('No se pudo consultar la tasa oficial. Escribe la tasa manualmente.');
}
