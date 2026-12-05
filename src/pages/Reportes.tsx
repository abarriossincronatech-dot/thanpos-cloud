import { useMemo, useState } from 'react';
import { BarChart3, Download, FileSpreadsheet, ReceiptText, Share2, TrendingUp } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useSalesDetailed } from '@/lib/queries';
import { buildAccountingWorkbook, excelSummaryText, reportFilename, shareWorkbook } from '@/lib/excel';
import { formatBs, formatRate, formatTaxRate, formatUsd, paymentLabel, round2 } from '@/lib/money';
import type { InvoiceSettings, Sale } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Field, Input, Notice, PageHeader, StatCard } from '@/components/ui';
import { addDaysISO, downloadBlob, formatDate, startOfMonthISO, todayISO } from '@/lib/utils';

export function ReportesPage() {
  const { tenant, invoiceSettings } = useAuth();
  const [from, setFrom] = useState(startOfMonthISO());
  const [to, setTo] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: sales = [], isLoading } = useSalesDetailed(tenant?.id, from, to);
  const completed = useMemo(() => sales.filter((sale) => sale.status === 'completada'), [sales]);

  const report = useMemo(() => {
    const total = round2(completed.reduce((sum, sale) => sum + Number(sale.total_bs), 0));
    const subtotal = round2(completed.reduce((sum, sale) => sum + Number(sale.subtotal_bs), 0));
    const exempt = round2(completed.reduce((sum, sale) => sum + Number(sale.exempt_bs), 0));
    const taxable = round2(completed.reduce((sum, sale) => sum + Number(sale.taxable_bs), 0));
    const tax = round2(completed.reduce((sum, sale) => sum + Number(sale.tax_bs), 0));
    const discount = round2(completed.reduce((sum, sale) => sum + Number(sale.discount_bs), 0));
    const invoiceNumbers = completed.map((sale) => sale.invoice_number).filter((n) => n > 0);
    const payments = new Map<string, { count: number; bs: number; usd: number }>();
    const products = new Map<string, { name: string; qty: number; total: number; tax: number }>();
    const days = new Map<string, number>();

    completed.forEach((sale) => {
      const day = new Date(sale.created_at).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
      days.set(day, round2((days.get(day) ?? 0) + Number(sale.total_bs)));
      (sale.sale_payments ?? []).forEach((payment) => {
        const current = payments.get(payment.method) ?? { count: 0, bs: 0, usd: 0 };
        current.count += 1;
        current.bs = round2(current.bs + Number(payment.amount_bs));
        current.usd = round2(current.usd + Number(payment.amount_usd));
        payments.set(payment.method, current);
      });
      (sale.sale_items ?? []).forEach((item) => {
        const key = item.product_id || item.name;
        const current = products.get(key) ?? { name: item.name, qty: 0, total: 0, tax: 0 };
        current.qty = Number((current.qty + Number(item.qty)).toFixed(3));
        current.total = round2(current.total + Number(item.total_bs));
        current.tax = round2(current.tax + Number(item.tax_bs));
        products.set(key, current);
      });
    });

    return {
      total, subtotal, exempt, taxable, tax, discount,
      tickets: completed.length,
      avg: completed.length ? round2(total / completed.length) : 0,
      first: invoiceNumbers.length ? Math.min(...invoiceNumbers) : 0,
      last: invoiceNumbers.length ? Math.max(...invoiceNumbers) : 0,
      payments: Array.from(payments.entries()).sort(([, a], [, b]) => b.bs - a.bs),
      top: Array.from(products.values()).sort((a, b) => b.total - a.total).slice(0, 10),
      days: Array.from(days.entries()).sort(([a], [b]) => a.localeCompare(b)),
    };
  }, [completed]);

  const settings: InvoiceSettings | null = invoiceSettings;

  function preset(kind: 'today' | 'week' | 'month' | 'prev') {
    if (kind === 'today') { setFrom(todayISO()); setTo(todayISO()); }
    if (kind === 'week') { setFrom(addDaysISO(todayISO(), -6)); setTo(todayISO()); }
    if (kind === 'month') { setFrom(startOfMonthISO()); setTo(todayISO()); }
    if (kind === 'prev') {
      const first = startOfMonthISO();
      const prevEnd = addDaysISO(first, -1);
      setFrom(prevEnd.slice(0, 8) + '01');
      setTo(prevEnd);
    }
  }

  async function exportExcel(mode: 'download' | 'share') {
    if (!tenant) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const fallbackSettings: InvoiceSettings = {
        tenant_id: tenant.id,
        business_name: tenant.name,
        rif: tenant.rif,
        address: tenant.address,
        phone: tenant.phone,
        email: tenant.email,
        invoice_title: 'FACTURA',
        invoice_prefix: 'F-',
        header_note: '',
        footer: 'Gracias por su compra.',
        cashier_label: 'Cajero',
        show_logo: false, show_rif: true, show_address: true, show_phone: true, show_customer: true,
        show_cashier: true, show_rate: true, show_tax_breakdown: true, show_payments: true,
        show_change: true, show_footer: true, paper_width: '80', accent_color: tenant.theme_color || '#2F80FF',
        logo_url: null, updated_at: new Date().toISOString(),
      };
      const workbook = await buildAccountingWorkbook({
        tenant,
        settings: settings ?? fallbackSettings,
        sales,
        from,
        to,
      });
      const filename = reportFilename(tenant, from, to);
      const summary = excelSummaryText(tenant, from, to, sales);
      if (mode === 'share') {
        await shareWorkbook(workbook, filename, summary);
        setMessage('Archivo listo. Si tu teléfono lo permite, se abrió el menú para compartir por WhatsApp.');
      } else {
        downloadBlob(workbook, filename);
        setMessage(`Excel descargado: ${filename}`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo generar el Excel.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Contabilidad"
        title="Reportes"
        subtitle={`Del ${formatDate(from)} al ${formatDate(to)} · montos fiscales en bolívares`}
        actions={
          <>
            <Button variant="outline" loading={busy} onClick={() => void exportExcel('share')} icon={<Share2 className="h-4 w-4" />}>Compartir</Button>
            <Button loading={busy} onClick={() => void exportExcel('download')} icon={<FileSpreadsheet className="h-4 w-4" />}>Descargar Excel</Button>
          </>
        }
      />

      <Card className="mb-3 p-2.5">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          <Field label="Desde"><Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="Hasta"><Input type="date" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <div className="flex items-end gap-1.5 sm:col-span-2">
            {[
              ['today', 'Hoy'], ['week', '7 días'], ['month', 'Este mes'], ['prev', 'Mes anterior'],
            ].map(([kind, label]) => (
              <Button key={kind} variant="outline" size="sm" onClick={() => preset(kind as 'today')}>{label}</Button>
            ))}
          </div>
          <div className="flex items-end">
            <Badge variant="primary">{report.tickets} tickets</Badge>
          </div>
        </div>
      </Card>

      {error ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}
      {message ? <div className="mb-3"><Notice tone="success">{message}</Notice></div> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total general" value={formatBs(report.total)} hint={`${formatUsd(tenant ? report.total / Math.max(Number(completed[0]?.rate ?? 1), 1) : 0)} ref.`} icon={<TrendingUp className="h-4 w-4" />} />
        <StatCard label="Subtotal" value={formatBs(report.subtotal)} hint={`Descuentos ${formatBs(report.discount)}`} icon={<ReceiptText className="h-4 w-4" />} tone="primary" />
        <StatCard label="Exento (E)" value={formatBs(report.exempt)} hint="productos sin IVA" icon={<BarChart3 className="h-4 w-4" />} tone="teal" />
        <StatCard label="IVA G16,00%" value={formatBs(report.tax)} hint={`Base ${formatBs(report.taxable)}`} icon={<FileSpreadsheet className="h-4 w-4" />} tone="warning" />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}>
              <p className="text-[13.5px] font-extrabold">Desglose fiscal del período</p>
              <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>Exactamente como debe leerlo la contadora.</p>
            </div>
            <div className="grid gap-px sm:grid-cols-2" style={{ background: 'var(--line)' }}>
              {[
                ['SUBTTL', formatBs(report.subtotal), 'Suma de renglones con descuentos'],
                ['EXENTO (E)', formatBs(report.exempt), 'Productos exentos de IVA'],
                [`BI G${formatTaxRate(tenant?.tax_rate ?? 16)}%`, formatBs(report.taxable), 'Base imponible gravada'],
                [`IVA G${formatTaxRate(tenant?.tax_rate ?? 16)}%`, formatBs(report.tax), 'Impuesto sobre la base gravada'],
                ['TOTAL', formatBs(report.total), 'Subtotal + IVA'],
                ['CORRELATIVOS', report.first ? `${report.first} al ${report.last}` : '—', 'Facturas completadas'],
              ].map(([label, value, hint]) => (
                <div key={label} className="px-4 py-3" style={{ background: 'var(--surface)' }}>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.1em]" style={{ color: 'var(--muted)' }}>{label}</p>
                  <p className="tabular mt-0.5 text-[17px] font-extrabold">{value}</p>
                  <p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{hint}</p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}><p className="text-[13.5px] font-extrabold">Métodos de pago</p></div>
            {report.payments.length === 0 ? (
              <EmptyState icon={<ReceiptText className="h-6 w-6" />} title="Sin cobros" description="No hay ventas completadas en el período." />
            ) : (
              <div className="thin-scroll overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Método</th><th className="text-right">Operaciones</th><th className="text-right">Total Bs</th><th className="text-right">Equivalente USD</th></tr></thead>
                  <tbody>
                    {report.payments.map(([method, value]) => (
                      <tr key={method}><td className="font-bold">{paymentLabel(method)}</td><td className="text-right">{value.count}</td><td className="text-right tabular font-bold">{formatBs(value.bs)}</td><td className="text-right tabular" style={{ color: 'var(--muted)' }}>{formatUsd(value.usd)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}><p className="text-[13.5px] font-extrabold">Top productos</p></div>
            {report.top.length === 0 ? (
              <EmptyState icon={<BarChart3 className="h-6 w-6" />} title="Sin productos vendidos" />
            ) : (
              <div className="thin-scroll overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Producto</th><th className="text-right">Cantidad</th><th className="text-right">Venta Bs</th><th className="text-right">IVA</th></tr></thead>
                  <tbody>
                    {report.top.map((product, index) => (
                      <tr key={`${product.name}-${index}`}><td><span className="mr-2 text-[11px] font-extrabold" style={{ color: 'var(--muted)' }}>{index + 1}</span><span className="font-bold">{product.name}</span></td><td className="text-right tabular">{product.qty}</td><td className="text-right tabular font-bold">{formatBs(product.total)}</td><td className="text-right tabular" style={{ color: 'var(--muted)' }}>{formatBs(product.tax)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-[13.5px] font-extrabold">Resumen del período</p>
            <div className="mt-3 space-y-1.5 text-[12.5px]">
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Tickets</span><strong>{report.tickets}</strong></div>
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Ticket promedio</span><strong className="tabular">{formatBs(report.avg)}</strong></div>
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Anuladas</span><strong>{sales.length - report.tickets}</strong></div>
              <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Tasa referencia</span><strong className="tabular">{completed[0] ? formatRate(completed[0].rate) : '—'}</strong></div>
            </div>
            <div className="mt-4 rounded-xl border p-3 text-[11.5px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
              El Excel incluye <strong style={{ color: 'var(--text)' }}>Resumen Ejecutivo</strong> con gráfico, <strong style={{ color: 'var(--text)' }}>Libro de Ventas Fiscal</strong> con fórmulas y <strong style={{ color: 'var(--text)' }}>Top Productos</strong>, usando el nombre y los colores de {tenant?.name || 'tu negocio'}.
            </div>
            <Button className="mt-3 w-full" variant="teal" loading={busy} onClick={() => void exportExcel('share')} icon={<Share2 className="h-4 w-4" />}>Compartir por WhatsApp</Button>
            <Button className="mt-2 w-full" variant="outline" loading={busy} onClick={() => void exportExcel('download')} icon={<Download className="h-4 w-4" />}>Descargar .xlsx</Button>
          </Card>

          <Card className="p-4">
            <p className="text-[13.5px] font-extrabold">Ventas por día</p>
            {report.days.length === 0 ? <p className="mt-2 text-[12px]" style={{ color: 'var(--muted)' }}>Sin datos.</p> : (
              <div className="mt-3 space-y-2">
                {report.days.slice(-10).map(([day, value]) => {
                  const max = Math.max(...report.days.map(([, v]) => v), 1);
                  return (
                    <div key={day}>
                      <div className="flex justify-between text-[11px]"><span style={{ color: 'var(--muted)' }}>{formatDate(day)}</span><span className="tabular font-bold">{formatBs(value)}</span></div>
                      <div className="mt-0.5 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--panel)' }}>
                        <div className="h-full rounded-full" style={{ width: `${Math.max(4, (value / max) * 100)}%`, background: 'linear-gradient(90deg, var(--primary), var(--teal))' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <Card className="p-4">
            <p className="text-[13.5px] font-extrabold">Para la contadora</p>
            <p className="mt-1 text-[11.5px] leading-relaxed" style={{ color: 'var(--muted)' }}>
              Todos los montos fiscales están en Bs. La hoja «Notas contables» explica cada cifra, los correlativos y por qué las anuladas no suman.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

export type { Sale };
