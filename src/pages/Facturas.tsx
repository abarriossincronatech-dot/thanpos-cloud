import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, CloudOff, FileText, Printer, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSalesDetailed } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { buildInvoiceHTML, printInvoice } from '@/lib/invoice';
import { formatBs, formatRate, formatUsd, paymentLabel } from '@/lib/money';
import { listPendingSales, syncPendingSales, type PendingSale } from '@/lib/offline';
import type { Sale } from '@/lib/types';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Input, Modal, Notice, PageHeader, Select } from '@/components/ui';
import { startOfMonthISO, todayISO } from '@/lib/utils';

export function FacturasPage() {
  const { tenant, invoiceSettings } = useAuth();
  const queryClient = useQueryClient();
  const [from, setFrom] = useState(startOfMonthISO());
  const [to, setTo] = useState(todayISO());
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('todas');
  const [selected, setSelected] = useState<Sale | null>(null);
  const [voidTarget, setVoidTarget] = useState<Sale | null>(null);
  const [voiding, setVoiding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingSale[]>([]);
  const [syncing, setSyncing] = useState(false);

  const { data: sales = [], isLoading, refetch } = useSalesDetailed(tenant?.id, from, to);

  const loadPending = () => void listPendingSales().then(setPending);
  useEffect(() => {
    loadPending();
    window.addEventListener('thanpos:pending', loadPending);
    return () => window.removeEventListener('thanpos:pending', loadPending);
  }, []);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sales.filter((sale) => {
      if (status !== 'todas' && sale.status !== status) return false;
      if (!term) return true;
      return (
        sale.invoice_code.toLowerCase().includes(term) ||
        (sale.customer_name ?? '').toLowerCase().includes(term) ||
        (sale.customer_rif ?? '').toLowerCase().includes(term)
      );
    });
  }, [sales, search, status]);

  const totals = useMemo(() => {
    const completed = filtered.filter((sale) => sale.status === 'completada');
    return {
      count: completed.length,
      total: completed.reduce((sum, sale) => sum + Number(sale.total_bs), 0),
      tax: completed.reduce((sum, sale) => sum + Number(sale.tax_bs), 0),
    };
  }, [filtered]);

  async function voidSale() {
    if (!voidTarget) return;
    setVoiding(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('void_sale', { p_sale: voidTarget.id });
      if (rpcError) throw new Error(rpcError.message);
      await queryClient.invalidateQueries({ queryKey: ['sales'] });
      await refetch();
      setVoidTarget(null);
      setSelected(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo anular la venta.');
    } finally {
      setVoiding(false);
    }
  }

  async function syncNow() {
    setSyncing(true);
    try {
      await syncPendingSales();
      loadPending();
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['products'] });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Historial fiscal"
        title="Facturas"
        subtitle={`${totals.count} ventas completadas · ${formatBs(totals.total)} · IVA ${formatBs(totals.tax)}`}
        actions={<Badge variant={pending.length ? 'warning' : 'success'}>{pending.length ? `${pending.length} por sincronizar` : 'Todo sincronizado'}</Badge>}
      />

      {error ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}

      {pending.length > 0 ? (
        <Card className="mb-3 overflow-hidden" style={{ borderColor: 'color-mix(in srgb, var(--warning) 35%, transparent)' }}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center gap-2">
              <CloudOff className="h-4 w-4" style={{ color: 'var(--warning)' }} />
              <p className="text-[13px] font-extrabold">Ventas guardadas sin internet</p>
            </div>
            <Button variant="outline" size="sm" loading={syncing} onClick={() => void syncNow()} icon={<RefreshCw className="h-4 w-4" />}>Sincronizar ahora</Button>
          </div>
          <div className="thin-scroll overflow-x-auto">
            <table className="table">
              <thead><tr><th>Factura local</th><th>Fecha</th><th>Cliente</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
              <tbody>
                {pending.map((item) => (
                  <tr key={item.client_uuid}>
                    <td className="font-extrabold">{item.sale.invoice_code}</td>
                    <td style={{ color: 'var(--muted)' }}>{new Date(item.created_at).toLocaleString('es-VE')}</td>
                    <td>{item.sale.customer_name}</td>
                    <td className="text-right tabular font-bold">{formatBs(item.sale.total_bs)}</td>
                    <td><Badge variant="warning">pendiente</Badge>{item.last_error ? <p className="mt-0.5 max-w-[220px] truncate text-[10px]" style={{ color: 'var(--danger)' }}>{item.last_error}</p> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      <Card className="mb-3 p-2.5">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))]">
          <div>
            <label className="label" htmlFor="f-from">Desde</label>
            <Input id="f-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="f-to">Hasta</label>
            <Input id="f-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="f-status">Estado</label>
            <Select id="f-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="todas">Todas</option>
              <option value="completada">Completadas</option>
              <option value="anulada">Anuladas</option>
            </Select>
          </div>
          <div>
            <label className="label" htmlFor="f-search">Buscar</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
              <Input id="f-search" className="!pl-9" placeholder="Factura, cliente o RIF" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="skeleton h-12" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<FileText className="h-6 w-6" />} title="Sin facturas en el período" description="Cambia el rango de fechas o registra una venta." />
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="table">
              <thead><tr><th>Factura</th><th>Fecha</th><th>Cliente</th><th className="text-right">Total Bs</th><th className="text-right">IVA</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {filtered.map((sale) => (
                  <tr key={sale.id} className="cursor-pointer" onClick={() => setSelected(sale)}>
                    <td><span className="font-extrabold">{sale.invoice_code}</span><p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{formatRate(sale.rate)} Bs/$</p></td>
                    <td style={{ color: 'var(--muted)' }}>{new Date(sale.created_at).toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td className="max-w-[200px] truncate">{sale.customer_name || 'Consumidor final'}</td>
                    <td className="text-right font-extrabold tabular">{formatBs(sale.total_bs)}</td>
                    <td className="text-right tabular" style={{ color: 'var(--muted)' }}>{formatBs(sale.tax_bs)}</td>
                    <td><Badge variant={sale.status === 'completada' ? 'success' : 'danger'}>{sale.status === 'completada' ? 'Completada' : 'Anulada'}</Badge></td>
                    <td className="text-right"><Button variant="ghost" size="sm" aria-label="Ver factura"><FileText className="h-3.5 w-3.5" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {selected && invoiceSettings && tenant ? (
        <Modal
          open
          onClose={() => setSelected(null)}
          title={`Factura ${selected.invoice_code}`}
          description={`${new Date(selected.created_at).toLocaleString('es-VE')} · ${selected.status === 'completada' ? 'Completada' : 'Anulada'}`}
          size="lg"
          footer={
            <>
              {selected.status === 'completada' ? <Button variant="danger" size="sm" onClick={() => setVoidTarget(selected)} icon={<Ban className="h-4 w-4" />}>Anular</Button> : null}
              <Button variant="outline" onClick={() => printInvoice(selected, invoiceSettings, tenant, true)} icon={<Printer className="h-4 w-4" />}>Copia</Button>
              <Button onClick={() => printInvoice(selected, invoiceSettings, tenant)} icon={<Printer className="h-4 w-4" />}>Imprimir</Button>
            </>
          }
        >
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                ['Subtotal', formatBs(selected.subtotal_bs)],
                ['Exento (E)', formatBs(selected.exempt_bs)],
                ['Base G', formatBs(selected.taxable_bs)],
                ['IVA', formatBs(selected.tax_bs)],
                ['Total', formatBs(selected.total_bs)],
                ['Total USD', formatUsd(selected.total_usd)],
                ['Tasa', formatRate(selected.rate)],
                ['Cambio', formatBs(selected.change_bs)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border px-2.5 py-2" style={{ borderColor: 'var(--line)' }}>
                  <p className="text-[9.5px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>{label}</p>
                  <p className="tabular text-[12.5px] font-bold">{value}</p>
                </div>
              ))}
            </div>
            <div className="rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
              <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>Pagos</p>
              {(selected.sale_payments ?? []).map((payment) => (
                <div key={payment.id} className="flex justify-between text-[12px]">
                  <span>{paymentLabel(payment.method)} {payment.reference ? `· ${payment.reference}` : ''}</span>
                  <span className="tabular">{formatBs(payment.amount_bs)}</span>
                </div>
              ))}
            </div>
            <div className="max-h-[52vh] overflow-y-auto rounded-xl border p-2" style={{ borderColor: 'var(--line)', background: '#0c1526' }}>
              <div dangerouslySetInnerHTML={{ __html: buildInvoiceHTML(selected, invoiceSettings, tenant) }} />
            </div>
          </div>
        </Modal>
      ) : null}

      <ConfirmDialog
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        onConfirm={() => void voidSale()}
        loading={voiding}
        title="Anular factura"
        message={`¿Anular la factura ${voidTarget?.invoice_code}? La venta se conserva para auditoría y deja de sumar en los reportes.`}
        confirmLabel="Anular factura"
      />
    </>
  );
}
