import Decimal from 'decimal.js';
import type { CartLine, CartLineTotal, CartTotals, PaymentMethod, TaxType } from './types';

Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_UP });

export const TAX_RATE_DEFAULT = 16;

export function D(value: Decimal.Value | null | undefined): Decimal {
  if (value === null || value === undefined || value === '') return new Decimal(0);
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

export function round2(value: Decimal.Value): number {
  return D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}

export function round4(value: Decimal.Value): number {
  return D(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
}

export function roundQty(value: Decimal.Value): number {
  return D(value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toNumber();
}

export function parseNumber(value: string | number | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const raw = String(value ?? '').trim().replace(/\s/g, '');
  if (!raw) return 0;
  let normalized = raw;
  if (raw.includes(',') && raw.includes('.')) {
    normalized = raw.lastIndexOf(',') > raw.lastIndexOf('.')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw.replace(/,/g, '');
  } else if (raw.includes(',')) {
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else if (raw.includes('.')) {
    const parts = raw.split('.');
    if (parts.length > 2) normalized = parts.join('');
    else if (parts[1].length === 3 && parts[0] !== '0') normalized = parts.join('');
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

const bsFormatter = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const usdFormatter = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtyFormatter = new Intl.NumberFormat('es-VE', { maximumFractionDigits: 3 });

export function formatBs(value: Decimal.Value | null | undefined): string {
  return `Bs ${bsFormatter.format(round2(value ?? 0))}`;
}

export function formatBsPlain(value: Decimal.Value | null | undefined): string {
  return bsFormatter.format(round2(value ?? 0));
}

export function formatUsd(value: Decimal.Value | null | undefined): string {
  return `$ ${usdFormatter.format(round2(value ?? 0))}`;
}

export function formatUsdPlain(value: Decimal.Value | null | undefined): string {
  return usdFormatter.format(round2(value ?? 0));
}

export function formatQty(value: Decimal.Value | null | undefined): string {
  return qtyFormatter.format(roundQty(value ?? 0));
}

export function formatRate(value: Decimal.Value | null | undefined): string {
  return bsFormatter.format(D(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber());
}

export function formatTaxRate(value: Decimal.Value | null | undefined): string {
  return D(value ?? 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2).replace('.', ',');
}

export function convert(amount: Decimal.Value, from: 'USD' | 'VES', to: 'USD' | 'VES', rate: Decimal.Value): number {
  if (from === to) return round2(amount);
  const r = D(rate);
  if (r.lte(0)) return 0;
  return round2(from === 'USD' ? D(amount).mul(r) : D(amount).div(r));
}

export const PAYMENT_METHODS: Array<{ id: PaymentMethod; label: string; currency: 'USD' | 'VES'; short: string }> = [
  { id: 'efectivo_bs', label: 'Efectivo Bs', currency: 'VES', short: 'Efectivo Bs' },
  { id: 'efectivo_usd', label: 'Efectivo USD', currency: 'USD', short: 'Efectivo USD' },
  { id: 'pago_movil', label: 'Pago Móvil', currency: 'VES', short: 'Pago Móvil' },
  { id: 'transferencia', label: 'Transferencia', currency: 'VES', short: 'Transferencia' },
  { id: 'tarjeta', label: 'Punto de venta', currency: 'VES', short: 'Punto' },
  { id: 'zelle', label: 'Zelle', currency: 'USD', short: 'Zelle' },
  { id: 'binance', label: 'Binance Pay', currency: 'USD', short: 'Binance' },
  { id: 'credito', label: 'Fiado / Crédito', currency: 'USD', short: 'Fiado' },
];

export function paymentLabel(method: PaymentMethod | string): string {
  return PAYMENT_METHODS.find((m) => m.id === method)?.label ?? method;
}

export function paymentCurrency(method: PaymentMethod | string): 'USD' | 'VES' {
  return PAYMENT_METHODS.find((m) => m.id === method)?.currency ?? 'VES';
}

export function taxTag(taxType: TaxType): string {
  return taxType === 'G' ? '(G)' : '(E)';
}

/**
 * Reparte un descuento global (en USD) entre las líneas, en céntimos de Bs.
 * Devuelve el descuento global en Bs que corresponde a cada línea.
 */
export function allocateGlobalDiscount(lines: CartLine[], globalDiscountUsd: number, rate: number): number[] {
  if (lines.length === 0) return [];
  const globalCents = Math.max(0, Math.round(round2(D(globalDiscountUsd).mul(rate)) * 100));
  if (globalCents === 0) return lines.map(() => 0);

  const nets = lines.map((line) => {
    const unitBs = round2(D(line.priceUsd).mul(rate));
    const grossCents = Math.round(round2(D(unitBs).mul(line.qty)) * 100);
    const manualCents = Math.round(round2(D(line.discountUsd).mul(rate)) * 100);
    return Math.max(0, grossCents - manualCents);
  });
  const totalNetCents = nets.reduce((sum, value) => sum + value, 0);
  if (totalNetCents <= 0) return lines.map(() => 0);
  if (globalCents >= totalNetCents) return nets.map((cents) => cents / 100);

  const decimals = nets.map((cents) => D(globalCents).mul(cents).div(totalNetCents));
  const floors = decimals.map((value) => value.floor().toNumber());
  let remainder = globalCents - floors.reduce((sum, value) => sum + value, 0);
  const order = decimals
    .map((value, index) => ({ index, fraction: value.minus(value.floor()).toNumber() }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < order.length && remainder > 0; i += 1) {
    floors[order[i].index] += 1;
    remainder -= 1;
  }
  return floors.map((cents) => cents / 100);
}

export interface ComputeOptions {
  globalDiscountUsd?: number;
  taxRate?: number;
}

export function computeCart(lines: CartLine[], rate: number, options: ComputeOptions = {}): CartTotals {
  const safeRate = D(rate).lte(0) ? 0 : D(rate).toNumber();
  const taxRate = D(options.taxRate ?? TAX_RATE_DEFAULT).toNumber();
  const globalDiscountUsd = Math.max(0, D(options.globalDiscountUsd ?? 0).toNumber());
  const allocations = allocateGlobalDiscount(lines, globalDiscountUsd, safeRate || 1);

  let subtotalBs = 0;
  let exemptBs = 0;
  let taxableBs = 0;
  let discountBs = 0;

  const computed: CartLineTotal[] = lines.map((line, index) => {
    const unitBs = round2(D(line.priceUsd).mul(safeRate || 1));
    const grossBs = round2(D(unitBs).mul(line.qty));
    const manualDiscountBs = round2(D(line.discountUsd).mul(safeRate || 1));
    const allocation = allocations[index] ?? 0;
    const totalDiscount = Math.min(grossBs, round2(D(manualDiscountBs).plus(allocation)));
    const netBs = round2(D(grossBs).minus(totalDiscount));
    discountBs = round2(D(discountBs).plus(totalDiscount));
    subtotalBs = round2(D(subtotalBs).plus(netBs));
    if (line.taxType === 'G') taxableBs = round2(D(taxableBs).plus(netBs));
    else exemptBs = round2(D(exemptBs).plus(netBs));
    return {
      line,
      unitBs,
      grossBs,
      discountBs: round2(manualDiscountBs),
      globalDiscountBs: round2(allocation),
      netBs,
      totalBs: netBs,
      totalUsd: round2(D(netBs).div(safeRate || 1)),
    };
  });

  const taxBs = round2(D(taxableBs).mul(taxRate).div(100));
  const totalBs = round2(D(subtotalBs).plus(taxBs));
  const totalUsd = round2(D(totalBs).div(safeRate || 1));

  return {
    rate: safeRate,
    subtotalBs,
    exemptBs,
    taxableBs,
    taxBs,
    discountBs,
    totalBs,
    totalUsd,
    lines: computed,
  };
}

/** Convierte las líneas del carrito al payload que consume la función create_sale. */
export function cartToSaleItems(totals: CartTotals): Array<{
  product_id: string;
  qty: number;
  discount_bs: number;
}> {
  return totals.lines.map((line) => ({
    product_id: line.line.productId,
    qty: roundQty(line.line.qty),
    discount_bs: round2(D(line.discountBs).plus(line.globalDiscountBs)),
  }));
}

export function changeInBs(paidUsd: number, totalUsd: number, rate: number): number {
  return round2(D(Math.max(0, D(paidUsd).minus(totalUsd).toNumber())).mul(rate));
}
