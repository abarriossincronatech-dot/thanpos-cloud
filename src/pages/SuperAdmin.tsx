import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Activity, Building2, CheckCircle2, CircleSlash, PauseCircle, Search, ShieldCheck, Smartphone, TriangleAlert } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSuperadminData } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { formatBs, formatUsd } from '@/lib/money';
import type { TenantOverview, TenantStatus } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Input, Modal, Notice, PageHeader, Select, StatCard } from '@/components/ui';
import { elapsed, formatDate } from '@/lib/utils';

export function SuperAdminPage() {
  const { isSuperadmin } = useAuth();
  const queryClient = useQueryClient();
  const { data, isLoading, refetch } = useSuperadminData();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('todos');
  const [selected, setSelected] = useState<TenantOverview | null>(null);
  const [deviceLimit, setDeviceLimit] = useState('3');
  const [plan, setPlan] = useState('Básico');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tenants = data?.tenants ?? [];
  const devices = data?.devices ?? [];

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return tenants.filter((tenant) => {
      if (status !== 'todos' && tenant.status !== status) return false;
      if (!term) return true;
      return tenant.name.toLowerCase().includes(term) || tenant.slug.toLowerCase().includes(term) || tenant.rif.toLowerCase().includes(term);
    });
  }, [tenants, search, status]);

  const totals = useMemo(() => ({
    businesses: tenants.length,
    active: tenants.filter((tenant) => tenant.status === 'active').length,
    suspended: tenants.filter((tenant) => tenant.status === 'suspended').length,
    online: tenants.reduce((sum, tenant) => sum + tenant.devices_online, 0),
    revenue: tenants.reduce((sum, tenant) => sum + tenant.revenue_30d_bs, 0),
  }), [tenants]);

  if (!isSuperadmin) {
    return (
      <Card>
        <EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="Acceso reservado" description="Esta sección solo está disponible para el Super Administrador de ThanPos Cloud." />
      </Card>
    );
  }

  async function updateTenant(tenant: TenantOverview, patch: { status?: TenantStatus; device_limit?: number; plan?: string }) {
    setSaving(true); setError(null);
    try {
      const { error: updateError } = await supabase.from('tenants').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', tenant.id);
      if (updateError) throw updateError;
      await refetch();
      setSelected(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo actualizar el negocio.');
    } finally { setSaving(false); }
  }

  async function revokeDevice(id: string) {
    setSaving(true);
    try {
      await supabase.from('tenant_devices').update({ revoked: true }).eq('id', id);
      await refetch();
    } finally { setSaving(false); }
  }

  function openManage(tenant: TenantOverview) {
    setSelected(tenant);
    setDeviceLimit(String(tenant.device_limit));
    setPlan(tenant.plan);
    setError(null);
  }

  return (
    <>
      <PageHeader
        eyebrow="Control de la plataforma"
        title="Super Admin"
        subtitle="Negocios, equipos conectados y suspensión en tiempo real"
        actions={<Button variant="outline" onClick={() => void refetch()}>Actualizar</Button>}
      />

      {error ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Negocios" value={String(totals.businesses)} hint={`${totals.active} activos · ${totals.suspended} suspendidos`} icon={<Building2 className="h-4 w-4" />} />
        <StatCard label="Equipos en línea" value={String(totals.online)} hint="últimos 5 minutos" icon={<Smartphone className="h-4 w-4" />} tone="teal" />
        <StatCard label="Ventas 30 días" value={formatBs(totals.revenue)} hint="todos los negocios" icon={<Activity className="h-4 w-4" />} tone="primary" />
        <StatCard label="Suspendidos" value={String(totals.suspended)} hint="escrituras bloqueadas en RLS" icon={<TriangleAlert className="h-4 w-4" />} tone={totals.suspended > 0 ? 'danger' : 'success'} />
      </div>

      <Card className="mt-4 mb-3 p-2.5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
            <Input className="!pl-9" placeholder="Buscar negocio, slug o RIF…" value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          <Select className="sm:!w-52" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="todos">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="past_due">Pago pendiente</option>
            <option value="suspended">Suspendidos</option>
          </Select>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, index) => <div key={index} className="skeleton h-14" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Building2 className="h-6 w-6" />} title="Sin negocios" description="Cuando se registren negocios aparecerán aquí." />
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="table">
              <thead><tr><th>Negocio</th><th>Estado</th><th>Plan</th><th className="text-right">Equipos</th><th className="text-right">Ventas 30d</th><th>Última actividad</th><th /></tr></thead>
              <tbody>
                {filtered.map((tenant) => (
                  <tr key={tenant.id}>
                    <td>
                      <p className="font-extrabold">{tenant.name}</p>
                      <p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{tenant.rif || 'sin RIF'} · {tenant.slug}</p>
                    </td>
                    <td><Badge variant={tenant.status === 'active' ? 'success' : tenant.status === 'past_due' ? 'warning' : 'danger'}>{tenant.status === 'active' ? 'Activo' : tenant.status === 'past_due' ? 'Pago pendiente' : 'Suspendido'}</Badge></td>
                    <td style={{ color: 'var(--muted)' }}>{tenant.plan}</td>
                    <td className="text-right"><span className="font-bold">{tenant.devices_online}</span> / {tenant.devices_total} <span className="text-[10px]" style={{ color: 'var(--muted)' }}>(lím. {tenant.device_limit})</span></td>
                    <td className="text-right"><span className="font-bold tabular">{formatBs(tenant.revenue_30d_bs)}</span><p className="text-[10px]" style={{ color: 'var(--muted)' }}>{tenant.sales_30d} tickets</p></td>
                    <td style={{ color: 'var(--muted)' }}>{elapsed(tenant.last_activity)}</td>
                    <td className="text-right"><Button variant="outline" size="sm" onClick={() => openManage(tenant)}>Gestionar</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}><p className="text-[13.5px] font-extrabold">Equipos conectados</p><p className="text-[11px]" style={{ color: 'var(--muted)' }}>PC, teléfono o navegador de cada negocio</p></div>
          {devices.length === 0 ? (
            <p className="px-4 py-8 text-center text-[12px]" style={{ color: 'var(--muted)' }}>Sin equipos registrados.</p>
          ) : (
            <div className="thin-scroll max-h-[460px] overflow-y-auto">
              {devices.slice(0, 40).map((device) => {
                const tenant = tenants.find((item) => item.id === device.tenant_id);
                const online = Date.now() - new Date(device.last_seen).getTime() < 5 * 60_000;
                return (
                  <div key={device.id} className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5 last:border-0" style={{ borderColor: 'var(--line)' }}>
                    <div className="flex items-center gap-2.5">
                      <span className="relative flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: 'var(--panel)' }}>
                        <Smartphone className="h-4 w-4" style={{ color: online ? 'var(--success)' : 'var(--muted)' }} />
                        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2" style={{ background: online ? 'var(--success)' : 'var(--muted)', borderColor: 'var(--surface)' }} />
                      </span>
                      <div>
                        <p className="text-[12.5px] font-bold">{device.device_name} <span style={{ color: 'var(--muted)' }}>· {tenant?.name ?? '—'}</span></p>
                        <p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{device.platform} · {device.browser} · {elapsed(device.last_seen)}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={device.revoked ? 'danger' : online ? 'success' : 'default'}>{device.revoked ? 'revocado' : online ? 'en línea' : 'inactivo'}</Badge>
                      {!device.revoked ? <Button variant="ghost" size="sm" onClick={() => void revokeDevice(device.id)} disabled={saving}>Desconectar</Button> : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="p-4">
          <p className="text-[13.5px] font-extrabold">Cómo funciona la suspensión</p>
          <div className="mt-3 space-y-2 text-[12px]" style={{ color: 'var(--muted)' }}>
            <p className="flex items-start gap-2"><PauseCircle className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--warning)' }} /> <strong style={{ color: 'var(--text)' }}>Pago pendiente:</strong> permite consultar, pero bloquea ventas y escrituras.</p>
            <p className="flex items-start gap-2"><CircleSlash className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--danger)' }} /> <strong style={{ color: 'var(--text)' }}>Suspendido:</strong> el POS se bloquea en tiempo real y la base de datos rechaza escrituras por RLS.</p>
            <p className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--success)' }} /> <strong style={{ color: 'var(--text)' }}>Activo:</strong> operación normal, con límite de equipos y correlativos.</p>
          </div>
          <p className="mt-3 rounded-lg border px-2.5 py-2 text-[11px]" style={{ borderColor: 'var(--line)' }}>
            El cambio llega al instante por Realtime: el cajero ve la pantalla de bloqueo sin recargar.
          </p>
        </Card>
      </div>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Gestionar ${selected.name}` : 'Gestionar negocio'}
        description={selected ? `${selected.rif || 'sin RIF'} · ${selected.slug} · creado ${formatDate(selected.created_at)}` : undefined}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setSelected(null)} disabled={saving}>Cerrar</Button>
            {selected ? <Button loading={saving} onClick={() => void updateTenant(selected, { device_limit: Math.max(1, Number(deviceLimit) || 1), plan })}>Guardar cambios</Button> : null}
          </>
        }
      >
        {selected ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border p-3 text-[12px]" style={{ borderColor: 'var(--line)' }}>
                <p style={{ color: 'var(--muted)' }}>Ventas 30 días</p>
                <p className="tabular text-lg font-extrabold">{formatBs(selected.revenue_30d_bs)}</p>
                <p style={{ color: 'var(--muted)' }}>{selected.sales_30d} tickets · {formatUsd(selected.revenue_30d_bs / 36.5)} ref.</p>
              </div>
              <div className="rounded-xl border p-3 text-[12px]" style={{ borderColor: 'var(--line)' }}>
                <p style={{ color: 'var(--muted)' }}>Equipos</p>
                <p className="tabular text-lg font-extrabold">{selected.devices_online} en línea</p>
                <p style={{ color: 'var(--muted)' }}>{selected.devices_total} registrados de {selected.device_limit}</p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="sa-plan">Plan</label>
                <Select id="sa-plan" value={plan} onChange={(event) => setPlan(event.target.value)}>
                  <option value="Básico">Básico</option>
                  <option value="Profesional">Profesional</option>
                  <option value="Negocio">Negocio</option>
                  <option value="Ilimitado">Ilimitado</option>
                </Select>
              </div>
              <div>
                <label className="label" htmlFor="sa-limit">Límite de equipos</label>
                <Input id="sa-limit" inputMode="numeric" value={deviceLimit} onChange={(event) => setDeviceLimit(event.target.value)} />
              </div>
            </div>

            <div>
              <p className="label">Estado del negocio</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {([
                  ['active', 'Activo', 'success'],
                  ['past_due', 'Pago pendiente', 'warning'],
                  ['suspended', 'Suspender', 'danger'],
                ] as const).map(([value, label, tone]) => (
                  <Button
                    key={value}
                    variant={selected.status === value ? 'primary' : 'outline'}
                    size="sm"
                    loading={saving && selected.status !== value}
                    onClick={() => void updateTenant(selected, { status: value })}
                    style={selected.status === value ? undefined : { color: tone === 'danger' ? 'var(--danger)' : tone === 'warning' ? 'var(--warning)' : 'var(--success)' }}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px]" style={{ color: 'var(--muted)' }}>El cambio se aplica de inmediato en todos los equipos conectados.</p>
            </div>

            <div className="rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
              <p className="text-[11px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>Equipos de este negocio</p>
              <div className="mt-2 space-y-1.5">
                {devices.filter((device) => device.tenant_id === selected.id).slice(0, 6).map((device) => (
                  <div key={device.id} className="flex items-center justify-between text-[11.5px]">
                    <span className="truncate">{device.device_name} · {device.platform}</span>
                    <div className="flex items-center gap-1.5">
                      <span style={{ color: 'var(--muted)' }}>{elapsed(device.last_seen)}</span>
                      {!device.revoked ? <button type="button" className="font-bold" style={{ color: 'var(--danger)' }} onClick={() => void revokeDevice(device.id)}>liberar</button> : null}
                    </div>
                  </div>
                ))}
                {devices.filter((device) => device.tenant_id === selected.id).length === 0 ? <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>Sin equipos.</p> : null}
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
