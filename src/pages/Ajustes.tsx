import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, Check, FileText, MonitorSmartphone, Printer, RefreshCw, Save, Smartphone, Upload } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useActiveRate, useDevices, useInvoiceSettings, useSaveInvoiceSettings } from '@/lib/queries';
import { reserveBlock } from '@/lib/offline';
import { supabase } from '@/lib/supabase';
import { buildInvoiceHTML, printTest } from '@/lib/invoice';
import { formatRate, parseNumber } from '@/lib/money';
import type { InvoiceSettings, PaperWidth, Sale } from '@/lib/types';
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Tabs, Textarea } from '@/components/ui';
import { elapsed } from '@/lib/utils';

type Tab = 'negocio' | 'factura' | 'equipos' | 'importar';

export function AjustesPage() {
  const { tenant, invoiceSettings, refresh, isSuperadmin, deviceId } = useAuth();
  const queryClient = useQueryClient();
  const { data: settingsRow } = useInvoiceSettings(tenant?.id);
  const { data: rate } = useActiveRate(tenant?.id);
  const { data: devices = [], refetch: refetchDevices } = useDevices(tenant?.id);
  const saveSettings = useSaveInvoiceSettings();
  const [tab, setTab] = useState<Tab>('negocio');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [business, setBusiness] = useState({ name: '', rif: '', address: '', phone: '', email: '', tax_rate: '16', theme_color: '#2F80FF' });
  const [rateInput, setRateInput] = useState('');
  const [settings, setSettings] = useState<Partial<InvoiceSettings>>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const [importPreview, setImportPreview] = useState<{ name: string; price_usd: number; category: string; tax_type: 'G' | 'E' }[]>([]);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!tenant) return;
    setBusiness({
      name: tenant.name,
      rif: tenant.rif,
      address: tenant.address,
      phone: tenant.phone,
      email: tenant.email,
      tax_rate: String(tenant.tax_rate ?? 16),
      theme_color: tenant.theme_color || '#2F80FF',
    });
  }, [tenant]);

  useEffect(() => {
    if (rate?.rate) setRateInput(String(rate.rate));
  }, [rate?.rate]);

  useEffect(() => {
    if (settingsRow) setSettings(settingsRow);
  }, [settingsRow]);

  const previewSettings: InvoiceSettings = useMemo(() => ({
    tenant_id: tenant?.id ?? '',
    business_name: business.name || tenant?.name || 'Mi negocio',
    rif: settings.rif ?? business.rif,
    address: settings.address ?? business.address,
    phone: settings.phone ?? business.phone,
    email: settings.email ?? business.email,
    invoice_title: settings.invoice_title ?? 'FACTURA',
    invoice_prefix: settings.invoice_prefix ?? 'F-',
    header_note: settings.header_note ?? '',
    footer: settings.footer ?? 'Gracias por su compra.',
    cashier_label: settings.cashier_label ?? 'Cajero',
    show_logo: settings.show_logo ?? false,
    show_rif: settings.show_rif ?? true,
    show_address: settings.show_address ?? true,
    show_phone: settings.show_phone ?? true,
    show_customer: settings.show_customer ?? true,
    show_cashier: settings.show_cashier ?? true,
    show_rate: settings.show_rate ?? true,
    show_tax_breakdown: settings.show_tax_breakdown ?? true,
    show_payments: settings.show_payments ?? true,
    show_change: settings.show_change ?? true,
    show_footer: settings.show_footer ?? true,
    paper_width: (settings.paper_width ?? '80') as PaperWidth,
    accent_color: settings.accent_color ?? business.theme_color,
    logo_url: settings.logo_url ?? null,
    updated_at: settings.updated_at ?? new Date().toISOString(),
  }), [settings, business, tenant]);

  const sampleSale = useMemo<Sale | null>(() => {
    if (!tenant) return null;
    const rateValue = Number(rateInput) || 1;
    return {
      id: 'preview', tenant_id: tenant.id, invoice_number: 1, invoice_code: `${previewSettings.invoice_prefix || 'F-'}000001`,
      customer_id: null, customer_name: 'María Pérez', customer_rif: 'V-12345678', rate: rateValue,
      subtotal_bs: 120, exempt_bs: 20, taxable_bs: 100, tax_bs: 16, discount_bs: 0, total_bs: 136,
      total_usd: 136 / rateValue, paid_usd: 136 / rateValue, change_bs: 0, status: 'completada',
      cashier_name: 'Caja 01', note: null, created_by: '', created_at: new Date().toISOString(),
      sale_items: [
        { id: '1', sale_id: 'preview', tenant_id: tenant.id, product_id: null, name: 'Harina P.A.N. 1 kg', sku: null, qty: 1, unit: 'un', unit_price_usd: 0.55, unit_price_bs: 0.55 * rateValue, tax_type: 'E', discount_usd: 0, discount_bs: 0, subtotal_bs: 20, tax_bs: 0, total_bs: 20, cost_usd: 0, total_usd: 20 / rateValue },
        { id: '2', sale_id: 'preview', tenant_id: tenant.id, product_id: null, name: 'Aceite Vegetal 1 L', sku: null, qty: 1, unit: 'un', unit_price_usd: 2.78, unit_price_bs: 2.78 * rateValue, tax_type: 'G', discount_usd: 0, discount_bs: 0, subtotal_bs: 100, tax_bs: 16, total_bs: 100, cost_usd: 0, total_usd: 100 / rateValue },
      ],
      sale_payments: [
        { id: 'p1', sale_id: 'preview', tenant_id: tenant.id, method: 'efectivo_bs', currency: 'VES', amount: 136, amount_usd: 136 / rateValue, amount_bs: 136, reference: null, created_at: new Date().toISOString() },
      ],
    };
  }, [tenant, previewSettings.invoice_prefix, rateInput]);

  const previewHtml = useMemo(() => {
    if (!sampleSale || !tenant) return '';
    return buildInvoiceHTML(sampleSale, previewSettings, tenant);
  }, [sampleSale, previewSettings, tenant]);

  async function saveBusiness(event: React.FormEvent) {
    event.preventDefault();
    if (!tenant) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      const { error: updateError } = await supabase.from('tenants').update({
        name: business.name.trim(),
        rif: business.rif.trim(),
        address: business.address.trim(),
        phone: business.phone.trim(),
        email: business.email.trim(),
        tax_rate: parseNumber(business.tax_rate) || 16,
        theme_color: business.theme_color,
        updated_at: new Date().toISOString(),
      }).eq('id', tenant.id);
      if (updateError) throw updateError;
      await refresh();
      setMessage('Datos del negocio guardados.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar.');
    } finally { setSaving(false); }
  }

  async function saveRate() {
    if (!tenant) return;
    const value = parseNumber(rateInput);
    if (value <= 0) { setError('La tasa debe ser mayor a cero.'); return; }
    setSaving(true); setError(null); setMessage(null);
    try {
      await supabase.from('exchange_rates').update({ is_active: false }).eq('tenant_id', tenant.id).eq('is_active', true);
      const { error: insertError } = await supabase.from('exchange_rates').insert({ tenant_id: tenant.id, rate: value, source: 'Manual', is_active: true });
      if (insertError) throw insertError;
      await queryClient.invalidateQueries({ queryKey: ['rate', tenant.id] });
      await queryClient.invalidateQueries({ queryKey: ['rates', tenant.id] });
      setMessage(`Tasa actualizada a Bs ${formatRate(value)} por USD.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar la tasa.');
    } finally { setSaving(false); }
  }

  async function saveInvoice(event: React.FormEvent) {
    event.preventDefault();
    if (!tenant) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await saveSettings.mutateAsync({
        ...previewSettings,
        tenant_id: tenant.id,
        business_name: previewSettings.business_name,
        updated_at: new Date().toISOString(),
      });
      await refresh();
      setMessage('Configuración de factura guardada.');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar la factura.');
    } finally { setSaving(false); }
  }

  async function revokeDevice(id: string) {
    if (!tenant) return;
    setSaving(true);
    try {
      await supabase.from('tenant_devices').update({ revoked: true }).eq('id', id);
      await refetchDevices();
    } finally { setSaving(false); }
  }

  async function handleImport(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(null); setMessage(null);
    try {
      const text = await file.text();
      const json = JSON.parse(text) as Record<string, unknown>;
      const rawProducts =
        (json.productos as unknown[]) ?? (json.products as unknown[]) ??
        ((json.data as Record<string, unknown> | undefined)?.productos as unknown[]) ??
        ((json.state as Record<string, unknown> | undefined)?.productos as unknown[]) ?? [];
      const mapped = (rawProducts as Array<Record<string, unknown>>)
        .map((item) => {
          const name = String(item.nombre ?? item.name ?? item.descripcion ?? '').trim();
          if (!name) return null;
          const price = Number(item.precioUsd ?? item.price_usd ?? item.precio ?? item.price ?? 0);
          const priceUsd = price > 500 ? price / 36.5 : price;
          return {
            name,
            price_usd: Number(priceUsd.toFixed(4)),
            category: String(item.categoria ?? item.category ?? 'Abarrotes'),
            tax_type: (String(item.tipoIva ?? item.tax_type ?? 'G').toUpperCase().startsWith('E') ? 'E' : 'G') as 'G' | 'E',
          };
        })
        .filter((item): item is { name: string; price_usd: number; category: string; tax_type: 'G' | 'E' } => Boolean(item))
        .slice(0, 2000);
      setImportPreview(mapped);
      if (mapped.length === 0) setError('No se encontraron productos en el archivo. Se aceptan respaldos de ThanPos / Bodega POS con arreglo productos o products.');
    } catch {
      setError('El archivo no es un JSON válido.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function confirmImport() {
    if (!tenant || importPreview.length === 0) return;
    setImporting(true); setError(null); setMessage(null);
    try {
      for (let index = 0; index < importPreview.length; index += 200) {
        const chunk = importPreview.slice(index, index + 200).map((item) => ({
          tenant_id: tenant.id,
          name: item.name,
          price_usd: item.price_usd,
          category: item.category,
          tax_type: item.tax_type,
          active: true,
        }));
        const { error: insertError } = await supabase.from('products').insert(chunk);
        if (insertError) throw insertError;
      }
      await queryClient.invalidateQueries({ queryKey: ['products', tenant.id] });
      setMessage(`${importPreview.length} productos importados correctamente.`);
      setImportPreview([]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo importar.');
    } finally { setImporting(false); }
  }

  async function reserveNow() {
    if (!tenant) return;
    setSaving(true); setError(null);
    try {
      const block = await reserveBlock(deviceId, 100);
      setMessage(block ? `Bloque reservado: ${block.start} al ${block.end}.` : 'No se pudo reservar. Revisa tu conexión.');
    } finally { setSaving(false); }
  }

  return (
    <>
      <PageHeader eyebrow="Configuración" title="Ajustes" subtitle="Negocio, factura, tasa, equipos y migración" />

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'negocio', label: 'Negocio', icon: <Building2 className="h-3.5 w-3.5" /> },
          { value: 'factura', label: 'Factura', icon: <FileText className="h-3.5 w-3.5" /> },
          { value: 'equipos', label: 'Equipos y tasa', icon: <MonitorSmartphone className="h-3.5 w-3.5" /> },
          { value: 'importar', label: 'Importar', icon: <Upload className="h-3.5 w-3.5" /> },
        ]}
      />

      <div className="mt-4">
        {error ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}
        {message ? <div className="mb-3"><Notice tone="success">{message}</Notice></div> : null}

        {tab === 'negocio' ? (
          <form onSubmit={saveBusiness} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card className="p-4">
              <p className="mb-3 text-[14px] font-extrabold">Datos del negocio</p>
              <div className="space-y-3">
                <Field label="Nombre / razón social" htmlFor="s-name"><Input id="s-name" required value={business.name} onChange={(e) => setBusiness({ ...business, name: e.target.value })} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="RIF" htmlFor="s-rif"><Input id="s-rif" value={business.rif} onChange={(e) => setBusiness({ ...business, rif: e.target.value })} /></Field>
                  <Field label="Teléfono" htmlFor="s-phone"><Input id="s-phone" value={business.phone} onChange={(e) => setBusiness({ ...business, phone: e.target.value })} /></Field>
                </div>
                <Field label="Dirección" htmlFor="s-address"><Input id="s-address" value={business.address} onChange={(e) => setBusiness({ ...business, address: e.target.value })} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Correo" htmlFor="s-email"><Input id="s-email" type="email" value={business.email} onChange={(e) => setBusiness({ ...business, email: e.target.value })} /></Field>
                  <Field label="IVA (%)" htmlFor="s-tax" hint="Estándar en Venezuela: 16%."><Input id="s-tax" inputMode="decimal" value={business.tax_rate} onChange={(e) => setBusiness({ ...business, tax_rate: e.target.value })} /></Field>
                </div>
                <Field label="Color de marca" htmlFor="s-color" hint="Se usa en la interfaz y en el Excel.">
                  <div className="flex gap-2">
                    <input id="s-color" type="color" value={business.theme_color} onChange={(e) => setBusiness({ ...business, theme_color: e.target.value })} className="h-11 w-16 rounded-lg border-0 bg-transparent p-0" />
                    <Input value={business.theme_color} onChange={(e) => setBusiness({ ...business, theme_color: e.target.value })} />
                  </div>
                </Field>
                <Button type="submit" loading={saving} icon={<Save className="h-4 w-4" />}>Guardar negocio</Button>
              </div>
            </Card>
            <div className="space-y-3">
              <Card className="p-4">
                <p className="text-[13.5px] font-extrabold">Identidad ThanPos</p>
                <div className="mt-3 flex items-center gap-3 rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
                  <img src="/brand/icon.svg" alt="" className="h-12 w-12 rounded-xl" />
                  <div><p className="text-[13px] font-bold">ThanPos Cloud</p><p className="text-[11px]" style={{ color: 'var(--muted)' }}>Ventas claras, negocio tranquilo.</p></div>
                </div>
                <p className="mt-3 text-[11.5px]" style={{ color: 'var(--muted)' }}>El nombre del negocio, su RIF y este color se usan en las facturas y reportes.</p>
              </Card>
              <Card className="p-4">
                <p className="text-[13.5px] font-extrabold">Estado</p>
                <div className="mt-2 space-y-1.5 text-[12px]">
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Plan</span><Badge variant="primary">{tenant?.plan}</Badge></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Estado</span><Badge variant={tenant?.status === 'active' ? 'success' : 'warning'}>{tenant?.status}</Badge></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Límite de equipos</span><strong>{tenant?.device_limit}</strong></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Superadmin</span><strong>{isSuperadmin ? 'Sí' : 'No'}</strong></div>
                </div>
              </Card>
            </div>
          </form>
        ) : null}

        {tab === 'factura' ? (
          <form onSubmit={saveInvoice} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(280px,420px)]">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[14px] font-extrabold">Editor de factura</p>
                <Badge variant="primary">Vista previa en vivo</Badge>
              </div>
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Título" htmlFor="i-title"><Input id="i-title" value={previewSettings.invoice_title} onChange={(e) => setSettings({ ...settings, invoice_title: e.target.value })} /></Field>
                  <Field label="Prefijo de correlativo" htmlFor="i-prefix" hint="Ej.: F- genera F-000001"><Input id="i-prefix" value={previewSettings.invoice_prefix} onChange={(e) => setSettings({ ...settings, invoice_prefix: e.target.value })} /></Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Nombre impreso" htmlFor="i-name"><Input id="i-name" value={previewSettings.business_name} onChange={(e) => setSettings({ ...settings, business_name: e.target.value })} /></Field>
                  <Field label="RIF impreso" htmlFor="i-rif"><Input id="i-rif" value={previewSettings.rif} onChange={(e) => setSettings({ ...settings, rif: e.target.value })} /></Field>
                </div>
                <Field label="Dirección impresa" htmlFor="i-address"><Input id="i-address" value={previewSettings.address} onChange={(e) => setSettings({ ...settings, address: e.target.value })} /></Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Teléfono impreso" htmlFor="i-phone"><Input id="i-phone" value={previewSettings.phone} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} /></Field>
                  <Field label="Etiqueta del cajero" htmlFor="i-cashier"><Input id="i-cashier" value={previewSettings.cashier_label} onChange={(e) => setSettings({ ...settings, cashier_label: e.target.value })} /></Field>
                </div>
                <Field label="Nota superior" htmlFor="i-header"><Input id="i-header" value={previewSettings.header_note} onChange={(e) => setSettings({ ...settings, header_note: e.target.value })} placeholder="RIF, régimen, teléfono…" /></Field>
                <Field label="Pie de factura" htmlFor="i-footer"><Textarea id="i-footer" value={previewSettings.footer} onChange={(e) => setSettings({ ...settings, footer: e.target.value })} /></Field>
                <Field label="Formato de papel" htmlFor="i-paper">
                  <Select id="i-paper" value={previewSettings.paper_width} onChange={(e) => setSettings({ ...settings, paper_width: e.target.value as PaperWidth })}>
                    <option value="58">58 mm (térmica pequeña)</option>
                    <option value="80">80 mm (térmica estándar)</option>
                    <option value="letter">Carta / hoja normal</option>
                  </Select>
                </Field>

                <div>
                  <p className="label">Campos visibles</p>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {([
                      ['show_rif', 'RIF'], ['show_address', 'Dirección'], ['show_phone', 'Teléfono'],
                      ['show_customer', 'Cliente'], ['show_cashier', 'Cajero'], ['show_rate', 'Tasa de cambio'],
                      ['show_tax_breakdown', 'Desglose IVA'], ['show_payments', 'Pagos'], ['show_change', 'Cambio'],
                      ['show_footer', 'Pie'], ['show_logo', 'Logo'],
                    ] as const).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold" style={{ borderColor: 'var(--line)' }}>
                        <input type="checkbox" checked={Boolean(previewSettings[key])} onChange={(event) => setSettings({ ...settings, [key]: event.target.checked })} className="h-4 w-4 accent-blue-500" />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={saving} icon={<Save className="h-4 w-4" />}>Guardar factura</Button>
                  <Button type="button" variant="outline" onClick={() => sampleSale && printTest(previewSettings, tenant!)} icon={<Printer className="h-4 w-4" />}>Imprimir prueba</Button>
                  <Button type="button" variant="ghost" onClick={() => setSettings(settingsRow ?? {})} icon={<RefreshCw className="h-4 w-4" />}>Restaurar</Button>
                </div>
              </div>
            </Card>

            <div>
              <Card className="p-3">
                <p className="mb-2 px-1 text-[11px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>Vista previa · {previewSettings.paper_width === '58' ? '58 mm' : previewSettings.paper_width === '80' ? '80 mm' : 'Carta'}</p>
                <div className="mx-auto max-h-[70vh] overflow-y-auto rounded-lg p-2" style={{ background: '#fff' }} dangerouslySetInnerHTML={{ __html: previewHtml }} />
              </Card>
              <p className="mt-2 px-1 text-[11px]" style={{ color: 'var(--muted)' }}>
                La factura se imprime solo en Bs, con indicadores (G) e (E) por renglón, SUBTTL, EXENTO, BI G16,00%, IVA G16,00%, TOTAL y CAMBIO.
              </p>
            </div>
          </form>
        ) : null}

        {tab === 'equipos' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card className="overflow-hidden">
              <div className="flex items-center justify-between border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}>
                <p className="text-[14px] font-extrabold">Equipos del negocio</p>
                <Button variant="outline" size="sm" onClick={() => void refetchDevices()} icon={<RefreshCw className="h-3.5 w-3.5" />}>Actualizar</Button>
              </div>
              {devices.length === 0 ? (
                <p className="px-4 py-8 text-center text-[12px]" style={{ color: 'var(--muted)' }}>Sin equipos registrados.</p>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
                  {devices.map((device) => (
                    <div key={device.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}><Smartphone className="h-4 w-4" /></span>
                        <div>
                          <p className="text-[12.5px] font-bold">{device.device_name} {device.id === deviceId ? <Badge variant="success" className="ml-1">este equipo</Badge> : null}</p>
                          <p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{device.platform} · {device.browser} · {elapsed(device.last_seen)}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={device.revoked ? 'danger' : 'teal'}>{device.revoked ? 'revocado' : 'activo'}</Badge>
                        {!device.revoked ? <Button variant="ghost" size="sm" onClick={() => void revokeDevice(device.id)}>Revocar</Button> : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="space-y-3">
              <Card className="p-4">
                <p className="text-[14px] font-extrabold">Tasa de cambio</p>
                <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>Tasa activa: {rate ? `Bs ${formatRate(rate.rate)} / USD` : 'sin tasa'}</p>
                <div className="mt-3 flex gap-2">
                  <Input inputMode="decimal" value={rateInput} onChange={(event) => setRateInput(event.target.value)} placeholder="36,50" />
                  <Button onClick={() => void saveRate()} loading={saving}>Guardar</Button>
                </div>
                <p className="mt-2 text-[11px]" style={{ color: 'var(--muted)' }}>Cada venta conserva la tasa con la que se cobró.</p>
              </Card>
              <Card className="p-4">
                <p className="text-[14px] font-extrabold">Ventas sin internet</p>
                <p className="mt-1 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Este equipo reserva 100 correlativos para seguir facturando sin conexión. Al reconectar, las ventas se envían solas y conservan su número.
                </p>
                <Button variant="outline" size="sm" className="mt-3" loading={saving} onClick={() => void reserveNow()} icon={<Check className="h-4 w-4" />}>Reservar bloque ahora</Button>
              </Card>
              <Card className="p-4">
                <p className="text-[14px] font-extrabold">Impresión directa</p>
                <p className="mt-1 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  Para imprimir sin el cuadro de Chrome, abre el acceso directo con <code>--kiosk-printing</code>. Incluimos el archivo <code>ThanPos-Imprimir.bat</code> en la carpeta del proyecto.
                </p>
                <p className="mt-2 text-[11px]" style={{ color: 'var(--muted)' }}>Papel actual: {previewSettings.paper_width === '58' ? '58 mm' : previewSettings.paper_width === '80' ? '80 mm' : 'Carta'}</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => sampleSale && tenant && printTest(previewSettings, tenant)} icon={<Printer className="h-4 w-4" />}>Probar impresión</Button>
              </Card>
            </div>
          </div>
        ) : null}

        {tab === 'importar' ? (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card className="p-4">
              <p className="text-[14px] font-extrabold">Importar catálogo de ThanPos / Bodega POS</p>
              <p className="mt-1 text-[12px]" style={{ color: 'var(--muted)' }}>
                Sube el respaldo JSON de la app anterior. Se importan nombres, precios, categorías y tipo de IVA. No se duplican ventas.
              </p>
              <input ref={fileRef} type="file" accept="application/json,.json" onChange={(event) => void handleImport(event)} className="mt-3 block w-full cursor-pointer rounded-xl border p-3 text-[12px]" style={{ borderColor: 'var(--line-strong)' }} />
              {importPreview.length > 0 ? (
                <>
                  <div className="mt-3 flex items-center justify-between">
                    <p className="text-[12.5px] font-bold">{importPreview.length} productos listos</p>
                    <Button size="sm" loading={importing} onClick={() => void confirmImport()} icon={<Upload className="h-4 w-4" />}>Importar</Button>
                  </div>
                  <div className="thin-scroll mt-2 max-h-72 overflow-y-auto rounded-xl border" style={{ borderColor: 'var(--line)' }}>
                    <table className="table">
                      <thead><tr><th>Nombre</th><th>Categoría</th><th className="text-right">USD</th><th>Tipo</th></tr></thead>
                      <tbody>
                        {importPreview.slice(0, 50).map((item, index) => (
                          <tr key={`${item.name}-${index}`}><td className="max-w-[260px] truncate font-semibold">{item.name}</td><td style={{ color: 'var(--muted)' }}>{item.category}</td><td className="text-right tabular">{item.price_usd.toFixed(2)}</td><td><Badge variant={item.tax_type === 'E' ? 'teal' : 'primary'}>{item.tax_type}</Badge></td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {importPreview.length > 50 ? <p className="mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>Mostrando 50 de {importPreview.length}.</p> : null}
                </>
              ) : null}
            </Card>
            <Card className="p-4">
              <p className="text-[13.5px] font-extrabold">Cómo sacar el respaldo</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[12px]" style={{ color: 'var(--muted)' }}>
                <li>Abre la app anterior en el mismo navegador donde vendías.</li>
                <li>Busca Configuración → Respaldo / Exportar.</li>
                <li>Guarda el archivo `.json` y súbelo aquí.</li>
                <li>Revisa la vista previa y confirma la importación.</li>
              </ol>
              <p className="mt-3 rounded-lg border px-2.5 py-2 text-[11px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                Si la app anterior guardaba en localStorage, también puedes copiar la clave <code>bodegaPosVe:v1</code> desde las herramientas del navegador y guardarla como archivo .json.
              </p>
            </Card>
          </div>
        ) : null}
      </div>
    </>
  );
}
