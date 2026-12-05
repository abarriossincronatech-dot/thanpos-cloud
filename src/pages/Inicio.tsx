import { useMemo } from 'react';
import { ArrowRight, Banknote, CalendarDays, Package, ReceiptText, ShoppingCart, TrendingUp, TriangleAlert, Users, Wallet } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCustomers, useProducts, useRecentSales, useTodayStats, useActiveRate } from '@/lib/queries';
import { formatBs, formatRate, formatUsd } from '@/lib/money';
import { Badge, Button, Card, EmptyState, PageHeader, StatCard } from '@/components/ui';
import { navigate } from '@/lib/router';
import { formatTime, todayISO } from '@/lib/utils';

export function InicioPage() {
  const { tenant, profile, invoiceSettings, isSuperadmin } = useAuth();
  const { data: sales = [], isLoading } = useRecentSales(tenant?.id, 8);
  const { data: todaySales = [] } = useTodayStats(tenant?.id);
  const { data: products = [] } = useProducts(tenant?.id);
  const { data: customers = [] } = useCustomers(tenant?.id);
  const { data: activeRate } = useActiveRate(tenant?.id);
  const rate = Number(activeRate?.rate ?? 0);

  const stats = useMemo(() => {
    const completed = todaySales.filter((sale) => sale.status === 'completada');
    const total = completed.reduce((sum, sale) => sum + Number(sale.total_bs), 0);
    const tickets = completed.length;
    const lowStock = products.filter((product) => Number(product.stock) <= Number(product.min_stock)).length;
    const receivables = customers.reduce((sum, customer) => sum + Number(customer.balance_usd), 0);
    return { total, tickets, avg: tickets ? total / tickets : 0, lowStock, receivables };
  }, [todaySales, products, customers]);

  return (
    <>
      <PageHeader
        eyebrow={new Date().toLocaleDateString('es-VE', { weekday: 'long', day: 'numeric', month: 'long' })}
        title={`Hola, ${(profile?.full_name || 'equipo').split(' ')[0]}`}
        subtitle={tenant ? `${tenant.name} · ${tenant.plan} · ${tenant.status === 'active' ? 'operativo' : 'atención requerida'}` : undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/reportes')} icon={<TrendingUp className="h-4 w-4" />}>Reportes</Button>
            <Button onClick={() => navigate('/pos')} icon={<ShoppingCart className="h-4 w-4" />}>Vender ahora</Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ventas de hoy" value={formatBs(stats.total)} hint={`${stats.tickets} ticket${stats.tickets === 1 ? '' : 's'}`} icon={<Banknote className="h-4 w-4" />} />
        <StatCard label="Ticket promedio" value={formatBs(stats.avg)} hint={rate > 0 ? formatUsd(stats.avg / rate) : '—'} icon={<ReceiptText className="h-4 w-4" />} tone="teal" />
        <StatCard label="Stock bajo" value={String(stats.lowStock)} hint="productos por reponer" icon={<TriangleAlert className="h-4 w-4" />} tone={stats.lowStock > 0 ? 'warning' : 'success'} />
        <StatCard label="Por cobrar (fiado)" value={formatUsd(stats.receivables)} hint={`${customers.length} clientes registrados`} icon={<Users className="h-4 w-4" />} tone="primary" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}>
            <div>
              <p className="text-[13.5px] font-extrabold">Últimas ventas</p>
              <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>Se actualiza en tiempo real</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/facturas')} icon={<ArrowRight className="h-4 w-4" />}>Ver todas</Button>
          </div>
          {isLoading ? (
            <div className="space-y-2 p-4">{Array.from({ length: 4 }).map((_, index) => <div key={index} className="skeleton h-12" />)}</div>
          ) : sales.length === 0 ? (
            <EmptyState icon={<ReceiptText className="h-6 w-6" />} title="Aún no hay ventas" description="Registra tu primera venta desde el punto de venta." action={<Button onClick={() => navigate('/pos')}>Ir a vender</Button>} />
          ) : (
            <div className="thin-scroll overflow-x-auto">
              <table className="table">
                <thead><tr><th>Factura</th><th>Hora</th><th>Cliente</th><th className="text-right">Total</th></tr></thead>
                <tbody>
                  {sales.map((sale) => (
                    <tr key={sale.id} className="cursor-pointer" onClick={() => navigate('/facturas')}>
                      <td><span className="font-extrabold">{sale.invoice_code}</span></td>
                      <td style={{ color: 'var(--muted)' }}>{formatTime(sale.created_at)}</td>
                      <td className="max-w-[180px] truncate">{sale.customer_name || 'Consumidor final'}</td>
                      <td className="text-right font-extrabold tabular">{formatBs(sale.total_bs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="space-y-3">
          <Card className="p-4">
            <p className="text-[13.5px] font-extrabold">Accesos rápidos</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[
                { label: 'Vender', icon: ShoppingCart, path: '/pos' as const },
                { label: 'Productos', icon: Package, path: '/productos' as const },
                { label: 'Caja', icon: Wallet, path: '/caja' as const },
                { label: 'Facturas', icon: ReceiptText, path: '/facturas' as const },
              ].map(({ label, icon: Icon, path }) => (
                <button key={label} type="button" onClick={() => navigate(path)} className="flex flex-col items-start gap-2 rounded-xl border p-3 text-left transition-colors hover:bg-white/5" style={{ borderColor: 'var(--line)' }}>
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}><Icon className="h-4 w-4" /></span>
                  <span className="text-[12.5px] font-bold">{label}</span>
                </button>
              ))}
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[13.5px] font-extrabold">Estado del negocio</p>
              <Badge variant={tenant?.status === 'active' ? 'success' : 'warning'}>{tenant?.status === 'active' ? 'Activo' : tenant?.status === 'past_due' ? 'Pago pendiente' : 'Suspendido'}</Badge>
            </div>
            <div className="mt-3 space-y-1.5 text-[12px]" style={{ color: 'var(--muted)' }}>
              <p className="flex justify-between"><span>Tasa actual</span><strong className="tabular" style={{ color: 'var(--text)' }}>{activeRate ? `Bs ${formatRate(activeRate.rate)} / $` : 'Sin tasa'}</strong></p>
              <p className="flex justify-between"><span>Ancho de factura</span><strong style={{ color: 'var(--text)' }}>{invoiceSettings?.paper_width === '58' ? '58 mm' : invoiceSettings?.paper_width === '80' ? '80 mm' : 'Carta'}</strong></p>
              <p className="flex justify-between"><span>RIF</span><strong style={{ color: 'var(--text)' }}>{invoiceSettings?.rif || tenant?.rif || '—'}</strong></p>
              <p className="flex justify-between"><span>Equipos permitidos</span><strong style={{ color: 'var(--text)' }}>{tenant?.device_limit ?? '—'}</strong></p>
            </div>
            <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => navigate('/ajustes')}>Editar ajustes</Button>
          </Card>

          {isSuperadmin ? (
            <Card className="p-4" style={{ borderColor: 'color-mix(in srgb, var(--teal) 35%, transparent)' }}>
              <p className="text-[13.5px] font-extrabold">Modo Super Admin</p>
              <p className="mt-1 text-[11.5px]" style={{ color: 'var(--muted)' }}>Administra negocios, equipos y suspensiones.</p>
              <Button variant="teal" size="sm" className="mt-3 w-full" onClick={() => navigate('/superadmin')}>Abrir panel</Button>
            </Card>
          ) : null}

          <Card className="p-4">
            <p className="text-[13.5px] font-extrabold">Hoy</p>
            <div className="mt-2 flex items-center gap-2 text-[12px]" style={{ color: 'var(--muted)' }}>
              <CalendarDays className="h-4 w-4" /> {todayISO()}
            </div>
            <p className="mt-2 text-[11.5px]" style={{ color: 'var(--muted)' }}>Los correlativos y totales se calculan con la tasa de cada venta.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
