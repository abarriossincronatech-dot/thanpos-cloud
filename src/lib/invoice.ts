import type { InvoiceSettings, PaperWidth, Sale, Tenant } from './types';
import { formatBsPlain, formatRate, formatTaxRate, paymentLabel, taxTag } from './money';
import { formatDate as formatDateTime } from './utils';

function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function paperClass(width: PaperWidth): string {
  return width === '58' ? 'receipt--58' : width === '80' ? 'receipt--80' : 'receipt--letter';
}

function paperCss(width: PaperWidth): string {
  if (width === '58') return 'size: 58mm auto; margin: 2mm;';
  if (width === '80') return 'size: 80mm auto; margin: 3mm;';
  return 'size: letter portrait; margin: 12mm;';
}

function contentWidth(width: PaperWidth): string {
  if (width === '58') return '48mm';
  if (width === '80') return '72mm';
  return '186mm';
}

export function buildInvoiceHTML(
  sale: Sale,
  settings: InvoiceSettings,
  tenant: Tenant,
  options: { preview?: boolean; duplicate?: boolean } = {},
): string {
  const width = settings.paper_width;
  const taxRate = formatTaxRate(tenant.tax_rate ?? 16);
  const items = sale.sale_items ?? [];
  const payments = sale.sale_payments ?? [];
  const totalPaidBs = payments.reduce((sum, payment) => sum + Number(payment.amount_bs), 0);
  const change = Number(sale.change_bs ?? 0);
  const title = options.duplicate ? `${settings.invoice_title || 'FACTURA'} · COPIA` : settings.invoice_title || 'FACTURA';
  const logo = settings.logo_url
    ? `<div class="r-center" style="margin-bottom:4px"><img src="${esc(settings.logo_url)}" alt="Logo" style="max-height:42px;max-width:120px;object-fit:contain"></div>`
    : '';

  const itemRows = items
    .map((item) => {
      const name = `${esc(item.name)} <span class="r-tag">${taxTag(item.tax_type)}</span>`;
      return `
        <div class="r-row r-row--item">
          <div class="r-item-name">${name}<div class="r-small">${Number(item.qty).toLocaleString('es-VE', { maximumFractionDigits: 3 })} ${esc(item.unit)} × Bs ${formatBsPlain(item.unit_price_bs)}</div></div>
          <div class="r-num">Bs ${formatBsPlain(item.total_bs)}</div>
        </div>`;
    })
    .join('');

  const paymentRows = payments
    .map(
      (payment) => `
      <div class="r-row">
        <span>${esc(paymentLabel(payment.method))}</span>
        <span class="r-num">Bs ${formatBsPlain(payment.amount_bs)}</span>
      </div>`,
    )
    .join('');

  return `
  <div class="receipt ${paperClass(width)}" style="--paper-width:${contentWidth(width)}">
    ${settings.show_logo ? logo : ''}
    <div class="r-center">
      <div class="r-brand">${esc(settings.business_name || tenant.name)}</div>
      ${settings.show_rif && settings.rif ? `<div>RIF: ${esc(settings.rif)}</div>` : ''}
      ${settings.show_address && settings.address ? `<div>${esc(settings.address)}</div>` : ''}
      ${settings.show_phone && settings.phone ? `<div>Telf.: ${esc(settings.phone)}</div>` : ''}
    </div>
    <div class="r-rule"></div>
    <div class="r-center">
      <div class="r-title">${esc(title)}</div>
      <div>${esc(sale.invoice_code)}</div>
    </div>
    <div class="r-row"><span>Fecha</span><span>${esc(formatDateTime(sale.created_at, true))}</span></div>
    <div class="r-row"><span>${esc(settings.cashier_label || 'Cajero')}</span><span>${esc(sale.cashier_name || '—')}</span></div>
    ${settings.show_customer && sale.customer_name ? `<div class="r-row"><span>Cliente</span><span style="text-align:right">${esc(sale.customer_name)}${sale.customer_rif ? `<br>${esc(sale.customer_rif)}` : ''}</span></div>` : ''}
    ${settings.header_note ? `<div class="r-small" style="margin-top:3px">${esc(settings.header_note)}</div>` : ''}
    <div class="r-rule"></div>
    ${itemRows || '<div class="r-small">Sin renglones</div>'}
    <div class="r-rule"></div>
    <div class="r-row"><span>SUBTTL</span><span class="r-num">Bs ${formatBsPlain(sale.subtotal_bs)}</span></div>
    <div class="r-row"><span>EXENTO (E)</span><span class="r-num">Bs ${formatBsPlain(sale.exempt_bs)}</span></div>
    <div class="r-row"><span>BI G${taxRate}%</span><span class="r-num">Bs ${formatBsPlain(sale.taxable_bs)}</span></div>
    <div class="r-row"><span>IVA G${taxRate}%</span><span class="r-num">Bs ${formatBsPlain(sale.tax_bs)}</span></div>
    ${Number(sale.discount_bs) > 0 ? `<div class="r-row"><span>DESCUENTO</span><span class="r-num">- Bs ${formatBsPlain(sale.discount_bs)}</span></div>` : ''}
    <div class="r-rule"></div>
    <div class="r-row r-total"><span>TOTAL</span><span class="r-num">Bs ${formatBsPlain(sale.total_bs)}</span></div>
    ${settings.show_payments && paymentRows ? `<div class="r-rule"></div><div class="r-small" style="font-weight:700">PAGOS</div>${paymentRows}` : ''}
    ${settings.show_change ? `<div class="r-row"><span>CAMBIO</span><span class="r-num">Bs ${formatBsPlain(change)}</span></div>` : ''}
    ${settings.show_rate ? `<div class="r-small">Tasa aplicada: Bs ${formatRate(sale.rate)} por USD · Total ref. $ ${Number(sale.total_usd).toFixed(2)}</div>` : ''}
    <div class="r-rule"></div>
    <div class="r-center r-small">${esc(settings.footer || 'Gracias por su compra.')}</div>
    <div class="r-center r-small">Comprobante de venta. No sustituye factura fiscal del SENIAT.</div>
    <div class="r-barcode">${esc(sale.invoice_code)} · ${esc(new Date(sale.created_at).toISOString().slice(0, 10).replace(/-/g, ''))}</div>
  </div>`;
}

function invoiceDocument(inner: string, title: string, width: PaperWidth, settings: InvoiceSettings): string {
  return `<!doctype html>
<html lang="es-VE">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<style>
  @page { ${paperCss(width)} }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { font-family: "Courier New", ui-monospace, monospace; }
  .receipt { width: ${contentWidth(width)}; max-width: 100%; margin: 0 auto; background: #fff; color: #000; padding: 0; font-size: ${width === '58' ? '9px' : width === '80' ? '10.5px' : '12px'}; line-height: 1.35; }
  .receipt--letter { width: 100%; font-family: Arial, Helvetica, sans-serif; font-size: 13px; }
  .r-center { text-align: center; }
  .r-title { font-size: ${width === '58' ? '11px' : '13px'}; font-weight: 800; letter-spacing: .04em; }
  .r-brand { font-size: ${width === '58' ? '12px' : '15px'}; font-weight: 800; text-transform: uppercase; }
  .r-rule { border-top: 1px dashed #333; margin: 5px 0; }
  .r-row { display: flex; justify-content: space-between; gap: 6px; }
  .r-row--item { align-items: flex-start; }
  .r-item-name { flex: 1; min-width: 0; }
  .r-num { font-variant-numeric: tabular-nums; white-space: nowrap; }
  .r-total { font-size: ${width === '58' ? '12px' : '15px'}; font-weight: 800; }
  .r-small { font-size: ${width === '58' ? '8px' : '9.5px'}; }
  .r-tag { font-weight: 700; }
  .r-barcode { text-align: center; margin-top: 5px; font-size: 8px; letter-spacing: .06em; }
  .receipt--letter .r-barcode { margin-top: 20px; }
  @media print { html, body { width: auto; } }
</style>
</head>
<body>${inner}</body>
</html>`;
}

export function printInvoice(sale: Sale, settings: InvoiceSettings, tenant: Tenant, duplicate = false) {
  const html = invoiceDocument(
    buildInvoiceHTML(sale, settings, tenant, { duplicate }),
    `${settings.invoice_title || 'Factura'} ${sale.invoice_code}`,
    settings.paper_width,
    settings,
  );
  printHTML(html);
}

export function printTest(settings: InvoiceSettings, tenant: Tenant) {
  const fake: Sale = {
    id: 'test',
    tenant_id: tenant.id,
    invoice_number: 1,
    invoice_code: `${settings.invoice_prefix || 'F-'}000001`,
    customer_id: null,
    customer_name: 'Cliente de prueba',
    customer_rif: 'V-00000000',
    rate: 100,
    subtotal_bs: 100,
    exempt_bs: 20,
    taxable_bs: 80,
    tax_bs: 12.8,
    discount_bs: 0,
    total_bs: 112.8,
    total_usd: 1.13,
    paid_usd: 1.13,
    change_bs: 0,
    status: 'completada',
    cashier_name: 'Caja 01',
    note: null,
    created_by: '',
    created_at: new Date().toISOString(),
    sale_items: [
      {
        id: '1', sale_id: 'test', tenant_id: tenant.id, product_id: null, name: 'Producto gravado de prueba', sku: null,
        qty: 1, unit: 'un', unit_price_usd: 0.8, unit_price_bs: 80, tax_type: 'G', discount_usd: 0, discount_bs: 0,
        subtotal_bs: 80, tax_bs: 12.8, total_bs: 80, cost_usd: 0.5, total_usd: 0.8,
      },
      {
        id: '2', sale_id: 'test', tenant_id: tenant.id, product_id: null, name: 'Producto exento de prueba', sku: null,
        qty: 1, unit: 'un', unit_price_usd: 0.2, unit_price_bs: 20, tax_type: 'E', discount_usd: 0, discount_bs: 0,
        subtotal_bs: 20, tax_bs: 0, total_bs: 20, cost_usd: 0.1, total_usd: 0.2,
      },
    ],
    sale_payments: [
      {
        id: 'p1', sale_id: 'test', tenant_id: tenant.id, method: 'efectivo_bs', currency: 'VES',
        amount: 112.8, amount_usd: 1.13, amount_bs: 112.8, reference: null, created_at: new Date().toISOString(),
      },
    ],
  };
  printInvoice(fake, settings, tenant);
}

export function printHTML(html: string) {
  const existing = document.getElementById('thanpos-print-frame');
  if (existing) existing.remove();
  const iframe = document.createElement('iframe');
  iframe.id = 'thanpos-print-frame';
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  document.body.appendChild(iframe);
  const frameWindow = iframe.contentWindow;
  const frameDocument = iframe.contentDocument;
  if (!frameWindow || !frameDocument) return;
  frameDocument.open();
  frameDocument.write(html);
  frameDocument.close();

  const run = () => {
    try {
      frameWindow.focus();
      frameWindow.print();
    } finally {
      window.setTimeout(() => iframe.remove(), 60_000);
    }
  };
  if (frameDocument.readyState === 'complete') {
    window.setTimeout(run, 150);
  } else {
    iframe.onload = () => window.setTimeout(run, 150);
  }
}

export function invoiceWhatsAppText(sale: Sale, tenant: Tenant, settings: InvoiceSettings): string {
  return [
    `*${tenant.name}*`,
    `${settings.rif ? `RIF: ${settings.rif}\n` : ''}${settings.address ? `${settings.address}\n` : ''}`,
    `*${settings.invoice_title || 'FACTURA'} ${sale.invoice_code}*`,
    `Fecha: ${formatDateTime(sale.created_at, true)}`,
    sale.customer_name ? `Cliente: ${sale.customer_name}` : '',
    '',
    `Total: *Bs ${formatBsPlain(sale.total_bs)}*`,
    `IVA G${formatTaxRate(tenant.tax_rate ?? 16)}%: Bs ${formatBsPlain(sale.tax_bs)}`,
    `Exento: Bs ${formatBsPlain(sale.exempt_bs)}`,
    `Tasa: Bs ${formatRate(sale.rate)} / USD`,
    '',
    'Gracias por su compra.',
  ]
    .filter(Boolean)
    .join('\n');
}

