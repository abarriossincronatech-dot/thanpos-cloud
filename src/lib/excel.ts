import type { InvoiceSettings, Sale, SaleItem, Tenant } from './types';
import { D, formatTaxRate, paymentLabel, round2 } from './money';
import { downloadBlob, formatDate, todayISO } from './utils';

interface WorkbookInput {
  tenant: Tenant;
  settings: InvoiceSettings;
  sales: Sale[];
  from: string;
  to: string;
}

interface ChartPoint {
  label: string;
  value: number;
}

const MONEY_FMT = '#,##0.00';
const INT_FMT = '#,##0';

function argb(hex: string, alpha = 'FF'): string {
  const cleaned = hex.replace('#', '').trim();
  const full = cleaned.length === 3 ? cleaned.split('').map((c) => c + c).join('') : cleaned.padEnd(6, '0').slice(0, 6);
  return `${alpha}${full.toUpperCase()}`;
}

function mix(hex: string, target: string, amount: number): string {
  const parse = (value: string) => {
    const clean = value.replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
    return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
  };
  const a = parse(hex);
  const b = parse(target);
  const out = a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount));
  return `#${out.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

function localDateKey(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Caracas' });
}

function createBarChart(points: ChartPoint[], color: string, title: string): string | null {
  if (points.length === 0) return null;
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = 1000 * scale;
  canvas.height = 360 * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1000, 360);
  ctx.fillStyle = '#0a1730';
  ctx.font = '700 22px Arial';
  ctx.fillText(title, 40, 42);
  const max = Math.max(...points.map((point) => point.value), 1);
  const chartTop = 74;
  const chartBottom = 290;
  const chartLeft = 60;
  const chartRight = 960;
  const gap = 10;
  const barWidth = Math.max(4, (chartRight - chartLeft - gap * (points.length - 1)) / points.length);
  ctx.strokeStyle = '#d7e2f8';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i += 1) {
    const y = chartBottom - ((chartBottom - chartTop) / 4) * i;
    ctx.beginPath();
    ctx.moveTo(chartLeft, y);
    ctx.lineTo(chartRight, y);
    ctx.stroke();
  }
  points.forEach((point, index) => {
    const height = Math.max(2, (point.value / max) * (chartBottom - chartTop));
    const x = chartLeft + index * (barWidth + gap);
    const y = chartBottom - height;
    const gradient = ctx.createLinearGradient(0, y, 0, chartBottom);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, mix(color, '#ffffff', 0.35));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.roundRect(x, y, barWidth, height, 4);
    ctx.fill();
    if (points.length <= 16) {
      ctx.fillStyle = '#5a6b89';
      ctx.font = '500 12px Arial';
      const label = point.label.slice(5);
      ctx.save();
      ctx.translate(x + barWidth / 2, chartBottom + 16);
      ctx.fillText(label, -12, 0);
      ctx.restore();
    }
  });
  ctx.fillStyle = '#5a6b89';
  ctx.font = '500 13px Arial';
  ctx.fillText(`Máximo: Bs ${Math.round(max).toLocaleString('es-VE')}`, 60, 340);
  return canvas.toDataURL('image/png');
}

function styleTitle(sheet: import('exceljs').Worksheet, brand: string, text: string, subtitle: string, columns: number) {
  sheet.mergeCells(1, 1, 1, columns);
  const titleCell = sheet.getCell(1, 1);
  titleCell.value = text;
  titleCell.font = { bold: true, size: 17, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(brand) } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 34;
  sheet.mergeCells(2, 1, 2, columns);
  const subtitleCell = sheet.getCell(2, 1);
  subtitleCell.value = subtitle;
  subtitleCell.font = { size: 10, color: { argb: 'FF5A6B89' }, name: 'Arial' };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(2).height = 22;
}

export async function buildAccountingWorkbook({ tenant, settings, sales, from, to }: WorkbookInput): Promise<Blob> {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ThanPos Cloud';
  workbook.lastModifiedBy = tenant.name;
  workbook.created = new Date();
  workbook.company = tenant.name;
  workbook.title = `Reporte contable ${from} al ${to}`;

  const brand = settings.accent_color || tenant.theme_color || '#2F80FF';
  const brandSoft = mix(brand, '#ffffff', 0.86);
  const brandMid = mix(brand, '#ffffff', 0.55);
  const completed = sales.filter((sale) => sale.status === 'completada');
  const totalBs = round2(completed.reduce((sum, sale) => sum + Number(sale.total_bs), 0));
  const subtotal = round2(completed.reduce((sum, sale) => sum + Number(sale.subtotal_bs), 0));
  const exempt = round2(completed.reduce((sum, sale) => sum + Number(sale.exempt_bs), 0));
  const taxable = round2(completed.reduce((sum, sale) => sum + Number(sale.taxable_bs), 0));
  const tax = round2(completed.reduce((sum, sale) => sum + Number(sale.tax_bs), 0));
  const discount = round2(completed.reduce((sum, sale) => sum + Number(sale.discount_bs), 0));
  const tickets = completed.length;
  const avg = tickets ? round2(D(totalBs).div(tickets)) : 0;
  const invoiceNumbers = completed.map((sale) => sale.invoice_number);
  const firstInvoice = invoiceNumbers.length ? Math.min(...invoiceNumbers) : 0;
  const lastInvoice = invoiceNumbers.length ? Math.max(...invoiceNumbers) : 0;

  const dayMap = new Map<string, { total: number; tickets: number; tax: number }>();
  completed.forEach((sale) => {
    const key = localDateKey(sale.created_at);
    const current = dayMap.get(key) ?? { total: 0, tickets: 0, tax: 0 };
    current.total = round2(current.total + Number(sale.total_bs));
    current.tax = round2(current.tax + Number(sale.tax_bs));
    current.tickets += 1;
    dayMap.set(key, current);
  });
  const days = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-31)
    .map(([label, value]) => ({ label, ...value }));

  const paymentMap = new Map<string, { count: number; bs: number; usd: number }>();
  completed.forEach((sale) => {
    (sale.sale_payments ?? []).forEach((payment) => {
      const current = paymentMap.get(payment.method) ?? { count: 0, bs: 0, usd: 0 };
      current.count += 1;
      current.bs = round2(current.bs + Number(payment.amount_bs));
      current.usd = round2(current.usd + Number(payment.amount_usd));
      paymentMap.set(payment.method, current);
    });
  });

  const productMap = new Map<string, { name: string; qty: number; total: number; tax: number }>();
  completed.forEach((sale) => {
    (sale.sale_items ?? []).forEach((item) => {
      const key = item.product_id || item.name;
      const current = productMap.get(key) ?? { name: item.name, qty: 0, total: 0, tax: 0 };
      current.qty = Number((current.qty + Number(item.qty)).toFixed(3));
      current.total = round2(current.total + Number(item.total_bs));
      current.tax = round2(current.tax + Number(item.tax_bs));
      productMap.set(key, current);
    });
  });
  const topProducts = Array.from(productMap.values()).sort((a, b) => b.total - a.total).slice(0, 15);

  // ── Resumen Ejecutivo ─────────────────────────────────────────────
  const summary = workbook.addWorksheet('Resumen Ejecutivo', {
    properties: { tabColor: { argb: argb(brand) } },
    views: [{ showGridLines: false }],
  });
  summary.columns = Array.from({ length: 8 }, (_, index) => ({ width: index === 0 ? 28 : 18 }));
  styleTitle(summary, brand, `${tenant.name} · Resumen Ejecutivo`, `Reporte de ventas del ${formatDate(from)} al ${formatDate(to)} · Generado por ThanPos Cloud`, 8);

  const kpis = [
    ['Ventas totales', totalBs, MONEY_FMT],
    ['Tickets', tickets, INT_FMT],
    ['Ticket promedio', avg, MONEY_FMT],
    ['IVA G16,00%', tax, MONEY_FMT],
    ['Exento (E)', exempt, MONEY_FMT],
    ['Base gravada (G)', taxable, MONEY_FMT],
    ['Descuentos', discount, MONEY_FMT],
    ['Correlativo', `${firstInvoice || '—'} al ${lastInvoice || '—'}`, '@'],
  ] as const;
  kpis.forEach(([label, value, format], index) => {
    const row = 4 + Math.floor(index / 4) * 3;
    const column = 1 + (index % 4) * 2;
    const labelCell = summary.getCell(row, column);
    labelCell.value = label;
    labelCell.font = { size: 9, bold: true, color: { argb: 'FF5A6B89' }, name: 'Arial' };
    summary.mergeCells(row, column, row, column + 1);
    const valueCell = summary.getCell(row + 1, column);
    valueCell.value = value;
    valueCell.numFmt = format;
    valueCell.font = { size: 15, bold: true, color: { argb: argb(mix(brand, '#0a1730', 0.35)) }, name: 'Arial' };
    valueCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(brandSoft) } };
    valueCell.alignment = { vertical: 'middle', indent: 1 };
    valueCell.border = { top: { style: 'thin', color: { argb: argb(brandMid) } }, bottom: { style: 'thin', color: { argb: argb(brandMid) } }, left: { style: 'thin', color: { argb: argb(brandMid) } }, right: { style: 'thin', color: { argb: argb(brandMid) } } };
    summary.mergeCells(row + 1, column, row + 1, column + 1);
    summary.getRow(row + 1).height = 26;
  });

  const chartPoints: ChartPoint[] = days.map((day) => ({ label: day.label, value: day.total }));
  const chart = createBarChart(chartPoints, brand, 'Ventas por día (Bs)');
  if (chart) {
    const imageId = workbook.addImage({ base64: chart, extension: 'png' });
    summary.addImage(imageId, { tl: { col: 0.2, row: 10.2 }, ext: { width: 760, height: 274 } });
  }

  const paymentTitleRow = 26;
  summary.getCell(paymentTitleRow, 1).value = 'Desglose por método de pago';
  summary.getCell(paymentTitleRow, 1).font = { bold: true, size: 12, color: { argb: 'FF0A1730' }, name: 'Arial' };
  const paymentHeaders = ['Método', 'Operaciones', 'Total Bs', 'Equivalente USD'];
  paymentHeaders.forEach((header, index) => {
    const cell = summary.getCell(paymentTitleRow + 1, index + 1);
    cell.value = header;
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(brand) } };
    cell.alignment = { horizontal: index === 0 ? 'left' : 'right' };
  });
  let paymentRow = paymentTitleRow + 2;
  Array.from(paymentMap.entries())
    .sort(([, a], [, b]) => b.bs - a.bs)
    .forEach(([method, value], index) => {
      summary.getCell(paymentRow, 1).value = paymentLabel(method);
      summary.getCell(paymentRow, 2).value = value.count;
      summary.getCell(paymentRow, 3).value = value.bs;
      summary.getCell(paymentRow, 3).numFmt = MONEY_FMT;
      summary.getCell(paymentRow, 4).value = value.usd;
      summary.getCell(paymentRow, 4).numFmt = MONEY_FMT;
      if (index % 2 === 1) {
        for (let column = 1; column <= 4; column += 1) {
          summary.getCell(paymentRow, column).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(mix(brand, '#ffffff', 0.94)) } };
        }
      }
      paymentRow += 1;
    });

  // ── Libro de Ventas Fiscal ────────────────────────────────────────
  const book = workbook.addWorksheet('Libro de Ventas Fiscal', {
    properties: { tabColor: { argb: argb('#21C7A8') } },
    views: [{ state: 'frozen', ySplit: 3, xSplit: 2 }],
  });
  const headers = [
    'N°', 'Factura', 'Fecha', 'Hora', 'Cliente', 'RIF', 'Cajero',
    'Subtotal Bs', 'Exento (E) Bs', 'Base G Bs', 'IVA G16% Bs', 'Total Bs', 'Tasa', 'Total USD', 'Estado',
  ];
  book.columns = [
    { width: 5 }, { width: 13 }, { width: 12 }, { width: 9 }, { width: 28 }, { width: 15 }, { width: 18 },
    { width: 15 }, { width: 15 }, { width: 15 }, { width: 14 }, { width: 16 }, { width: 11 }, { width: 14 }, { width: 12 },
  ];
  styleTitle(book, brand, `${tenant.name} · Libro de Ventas Fiscal`, `RIF ${settings.rif || '—'} · Del ${formatDate(from)} al ${formatDate(to)} · Montos en Bolívares`, headers.length);
  headers.forEach((header, index) => {
    const cell = book.getCell(3, index + 1);
    cell.value = header;
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(brand) } };
    cell.alignment = { horizontal: index >= 7 && index <= 13 ? 'right' : 'left', vertical: 'middle', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: argb(brandMid) } } };
  });
  book.getRow(3).height = 30;
  book.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: headers.length } };

  completed.forEach((sale, index) => {
    const row = book.addRow([
      index + 1,
      sale.invoice_code,
      new Date(sale.created_at).toLocaleDateString('es-VE', { timeZone: 'America/Caracas' }),
      new Date(sale.created_at).toLocaleTimeString('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit' }),
      sale.customer_name || 'Consumidor final',
      sale.customer_rif || '',
      sale.cashier_name || '',
      sale.subtotal_bs,
      sale.exempt_bs,
      sale.taxable_bs,
      sale.tax_bs,
      sale.total_bs,
      sale.rate,
      sale.total_usd,
      sale.status === 'completada' ? 'Completada' : 'Anulada',
    ]);
    row.eachCell((cell, column) => {
      cell.font = { size: 9.5, name: 'Arial', color: { argb: 'FF26395C' } };
      if (column >= 8 && column <= 12) cell.numFmt = MONEY_FMT;
      if (column === 13) cell.numFmt = '#,##0.00';
      if (column === 14) cell.numFmt = MONEY_FMT;
      if (column >= 8 && column <= 14) cell.alignment = { horizontal: 'right' };
      if (index % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(mix(brand, '#ffffff', 0.95)) } };
    });
  });

  const lastDataRow = 3 + completed.length;
  const totalRow = book.addRow([
    '', 'TOTALES', '', '', '', '', '',
    { formula: `SUM(H4:H${Math.max(4, lastDataRow)})` },
    { formula: `SUM(I4:I${Math.max(4, lastDataRow)})` },
    { formula: `SUM(J4:J${Math.max(4, lastDataRow)})` },
    { formula: `SUM(K4:K${Math.max(4, lastDataRow)})` },
    { formula: `SUM(L4:L${Math.max(4, lastDataRow)})` },
    '',
    { formula: `SUM(N4:N${Math.max(4, lastDataRow)})` },
    '',
  ]);
  totalRow.eachCell((cell, column) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(mix(brand, '#0a1730', 0.2)) } };
    if (column >= 8 && column <= 12) cell.numFmt = MONEY_FMT;
    if (column === 14) cell.numFmt = MONEY_FMT;
    if (column >= 8) cell.alignment = { horizontal: 'right' };
  });
  book.views = [{ state: 'frozen', ySplit: 3, xSplit: 2 }];

  // ── Top Productos ─────────────────────────────────────────────────
  const top = workbook.addWorksheet('Top Productos', {
    properties: { tabColor: { argb: argb('#F6C453') } },
    views: [{ showGridLines: false }],
  });
  top.columns = [{ width: 42 }, { width: 14 }, { width: 18 }, { width: 12 }, { width: 18 }];
  styleTitle(top, brand, `${tenant.name} · Top Productos`, `Productos con mayor facturación en Bs · ${formatDate(from)} al ${formatDate(to)}`, 5);
  ['Producto', 'Cantidad', 'Venta Bs', '% del total', 'IVA Bs'].forEach((header, index) => {
    const cell = top.getCell(4, index + 1);
    cell.value = header;
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(brand) } };
    cell.alignment = { horizontal: index === 0 ? 'left' : 'right' };
  });
  topProducts.forEach((product, index) => {
    const row = top.addRow([
      product.name,
      product.qty,
      product.total,
      totalBs > 0 ? product.total / totalBs : 0,
      product.tax,
    ]);
    row.getCell(3).numFmt = MONEY_FMT;
    row.getCell(4).numFmt = '0.00%';
    row.getCell(5).numFmt = MONEY_FMT;
    row.eachCell((cell, column) => {
      cell.font = { size: 10, name: 'Arial', color: { argb: 'FF26395C' } };
      if (column >= 2) cell.alignment = { horizontal: 'right' };
      if (index % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(mix(brand, '#ffffff', 0.95)) } };
    });
  });
  if (topProducts.length) {
    const totalRowTop = top.addRow(['TOTAL', topProducts.reduce((sum, product) => sum + product.qty, 0), totalBs, 1, tax]);
    totalRowTop.eachCell((cell, column) => {
      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(mix(brand, '#0a1730', 0.2)) } };
      if (column >= 3) cell.numFmt = column === 4 ? '0.00%' : MONEY_FMT;
    });
  }

  // ── Pagos ─────────────────────────────────────────────────────────
  const paymentsSheet = workbook.addWorksheet('Pagos', {
    properties: { tabColor: { argb: argb('#9CC0FF') } },
    views: [{ showGridLines: false }],
  });
  paymentsSheet.columns = [{ width: 28 }, { width: 14 }, { width: 18 }, { width: 18 }];
  styleTitle(paymentsSheet, brand, `${tenant.name} · Desglose de Pagos`, `Todos los métodos convertidos a Bolívares · ${formatDate(from)} al ${formatDate(to)}`, 4);
  ['Método', 'Operaciones', 'Total Bs', 'Equivalente USD'].forEach((header, index) => {
    const cell = paymentsSheet.getCell(4, index + 1);
    cell.value = header;
    cell.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' }, name: 'Arial' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(brand) } };
    cell.alignment = { horizontal: index === 0 ? 'left' : 'right' };
  });
  Array.from(paymentMap.entries())
    .sort(([, a], [, b]) => b.bs - a.bs)
    .forEach(([method, value], index) => {
      const row = paymentsSheet.addRow([paymentLabel(method), value.count, value.bs, value.usd]);
      row.getCell(3).numFmt = MONEY_FMT;
      row.getCell(4).numFmt = MONEY_FMT;
      row.eachCell((cell, column) => {
        cell.font = { size: 10, name: 'Arial', color: { argb: 'FF26395C' } };
        if (column >= 2) cell.alignment = { horizontal: 'right' };
        if (index % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(mix(brand, '#ffffff', 0.95)) } };
      });
    });

  // ── Notas para la contable ────────────────────────────────────────
  const notes = workbook.addWorksheet('Notas contables', { views: [{ showGridLines: false }] });
  notes.columns = [{ width: 110 }];
  styleTitle(notes, brand, 'Notas para la contadora / contable', 'Cómo leer este reporte y de dónde sale cada cifra', 1);
  const notesList = [
    '1. Todos los montos fiscales están expresados en Bolívares (Bs). El monto en USD es solo referencia y se calculó con la tasa guardada en cada venta.',
    `2. SUBTTL = suma de los renglones después de descuentos. Para este período: Bs ${subtotal.toLocaleString('es-VE', { minimumFractionDigits: 2 })}.`,
    `3. EXENTO (E) = ventas de productos marcados como exentos. Para este período: Bs ${exempt.toLocaleString('es-VE', { minimumFractionDigits: 2 })}.`,
    `4. BI G${formatTaxRate(tenant.tax_rate ?? 16)}% = base imponible de productos gravados. Para este período: Bs ${taxable.toLocaleString('es-VE', { minimumFractionDigits: 2 })}.`,
    `5. IVA G${formatTaxRate(tenant.tax_rate ?? 16)}% = impuesto calculado sobre la base gravada. Para este período: Bs ${tax.toLocaleString('es-VE', { minimumFractionDigits: 2 })}.`,
    `6. TOTAL = SUBTTL + IVA. Para este período: Bs ${totalBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}.`,
    `7. Correlativos incluidos: del ${firstInvoice || '—'} al ${lastInvoice || '—'}. Cada factura conserva la tasa de cambio usada en el momento de la venta.`,
    '8. Las ventas anuladas no suman en los totales, pero se conservan en el sistema para auditoría. Este reporte incluye solo ventas completadas.',
    '9. El desglose por método de pago muestra el equivalente en Bs de cada cobro, incluyendo pagos en divisas convertidos a la tasa de la venta.',
    '10. Este reporte es un apoyo operativo y contable; no sustituye la declaración formal ni la factura fiscal emitida por una máquina autorizada por el SENIAT.',
  ];
  notesList.forEach((note, index) => {
    const cell = notes.getCell(4 + index, 1);
    cell.value = note;
    cell.font = { size: 10.5, name: 'Arial', color: { argb: 'FF26395C' } };
    cell.alignment = { wrapText: true, vertical: 'top' };
    notes.getRow(4 + index).height = 38;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

export function excelSummaryText(tenant: Tenant, from: string, to: string, sales: Sale[]): string {
  const completed = sales.filter((sale) => sale.status === 'completada');
  const total = round2(completed.reduce((sum, sale) => sum + Number(sale.total_bs), 0));
  const tax = round2(completed.reduce((sum, sale) => sum + Number(sale.tax_bs), 0));
  return [
    `*${tenant.name}* · Reporte de ventas`,
    `Período: ${formatDate(from)} al ${formatDate(to)}`,
    `Ventas: *Bs ${total.toLocaleString('es-VE', { minimumFractionDigits: 2 })}*`,
    `IVA: Bs ${tax.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`,
    `Tickets: ${completed.length}`,
    '',
    'Adjunto el libro fiscal en Excel. Generado con ThanPos Cloud.',
  ].join('\n');
}

export async function shareWorkbook(blob: Blob, filename: string, summary: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Reporte ThanPos',
        text: summary,
      });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'shared';
    }
  }
  downloadBlob(blob, filename);
  window.open(`https://wa.me/?text=${encodeURIComponent(summary)}`, '_blank', 'noopener');
  return 'downloaded';
}

export function reportFilename(tenant: Tenant, from: string, to: string): string {
  const clean = tenant.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `ThanPos-${clean || 'Reporte'}-${from}_${to}-${todayISO()}.xlsx`;
}

export type { SaleItem };

