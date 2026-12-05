/* ThanPos Cloud · Capa offline
   Guarda catálogo, clientes, tasa y configuración en IndexedDB.
   Las ventas hechas sin internet se guardan en una cola y se sincronizan
   con Supabase al reconectar, conservando su número de factura reservado. */

import type { Customer, ExchangeRate, InvoiceSettings, Product, Sale, SaleItem, SalePayment, Tenant } from './types';
import { supabase } from './supabase';
import { computeCart, round2 } from './money';
import type { CartLine } from './types';
import { uuid } from './utils';

const DB_NAME = 'thanpos-offline';
const DB_VERSION = 1;
const KV = 'kv';
const OUTBOX = 'outbox';
const BLOCKS = 'blocks';

export interface CachedTenantBundle {
  tenant: Tenant;
  invoiceSettings: InvoiceSettings | null;
  rate: ExchangeRate | null;
  products: Product[];
  customers: Customer[];
  cachedAt: string;
}

export interface OfflineSalePayload {
  client_uuid: string;
  items: Array<{ product_id: string; qty: number; discount_bs: number }>;
  payments: Array<{ method: string; currency: 'USD' | 'VES'; amount: number; reference: string | null }>;
  rate: number;
  customer_id: string | null;
  note: string | null;
  cashier_name: string;
  invoice_number: number | null;
  created_at: string;
}

export interface PendingSale {
  client_uuid: string;
  payload: OfflineSalePayload;
  sale: Sale;
  created_at: string;
  attempts: number;
  last_error: string | null;
}

export interface InvoiceBlock {
  start: number;
  end: number;
  next: number;
  device_id: string | null;
  created_at: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: 'client_uuid' });
      if (!db.objectStoreNames.contains(BLOCKS)) db.createObjectStore(BLOCKS, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir IndexedDB'));
  });
  return dbPromise;
}

async function tx<T>(store: string, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const objectStore = transaction.objectStore(store);
    let request: IDBRequest<T> | void;
    try {
      request = run(objectStore);
    } catch (error) {
      reject(error);
      return;
    }
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error ?? new Error('Error de IndexedDB'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Transacción cancelada'));
  });
}

export const offlineDb = {
  get: <T,>(store: string, key: IDBValidKey) => tx<T>(store, 'readonly', (s) => s.get(key) as IDBRequest<T>),
  set: (store: string, key: IDBValidKey, value: unknown) => tx(store, 'readwrite', (s) => s.put(value, key)),
  del: (store: string, key: IDBValidKey) => tx(store, 'readwrite', (s) => s.delete(key)),
  all: <T,>(store: string) => tx<T[]>(store, 'readonly', (s) => s.getAll() as IDBRequest<T[]>),
  clear: (store: string) => tx(store, 'readwrite', (s) => s.clear()),
};

export async function cacheBundle(bundle: Partial<CachedTenantBundle>, tenantId: string) {
  const current = (await offlineDb.get<CachedTenantBundle>(KV, `bundle:${tenantId}`)) ?? null;
  const next: CachedTenantBundle = {
    tenant: bundle.tenant ?? current?.tenant ?? ({} as Tenant),
    invoiceSettings: bundle.invoiceSettings ?? current?.invoiceSettings ?? null,
    rate: bundle.rate ?? current?.rate ?? null,
    products: bundle.products ?? current?.products ?? [],
    customers: bundle.customers ?? current?.customers ?? [],
    cachedAt: new Date().toISOString(),
  };
  await offlineDb.set(KV, `bundle:${tenantId}`, next);
  return next;
}

export async function readBundle(tenantId: string): Promise<CachedTenantBundle | null> {
  return (await offlineDb.get<CachedTenantBundle>(KV, `bundle:${tenantId}`)) ?? null;
}

export async function cacheProfile(key: string, value: unknown) {
  await offlineDb.set(KV, key, value);
}

export async function readProfile<T>(key: string): Promise<T | null> {
  return ((await offlineDb.get<T>(KV, key)) ?? null) as T | null;
}

// ── Bloques de numeración reservados ────────────────────────────────
export async function saveBlock(block: InvoiceBlock) {
  await offlineDb.set(BLOCKS, 'current', { id: 'current', ...block });
}

export async function readBlock(): Promise<InvoiceBlock | null> {
  return (await offlineDb.get<InvoiceBlock & { id: string }>(BLOCKS, 'current')) ?? null;
}

/** Devuelve el siguiente número de factura reservado o null si no hay bloque. */
export async function takeInvoiceNumber(): Promise<number | null> {
  const block = await readBlock();
  if (!block) return null;
  if (block.next > block.end) return null;
  const number = block.next;
  await saveBlock({ ...block, next: number + 1 });
  return number;
}

/**
 * Reserva un bloque de correlativos en el servidor. Requiere conexión.
 * Se llama al iniciar sesión y cuando el bloque local se agota.
 */
export async function reserveBlock(deviceId: string | null, size = 100): Promise<InvoiceBlock | null> {
  const { data, error } = await supabase.rpc('reserve_invoice_block', {
    p_size: size,
    p_device_id: deviceId,
  });
  if (error || !data) return null;
  const row = data as { start_number: number; end_number: number };
  const block: InvoiceBlock = {
    start: Number(row.start_number),
    end: Number(row.end_number),
    next: Number(row.start_number),
    device_id: deviceId,
    created_at: new Date().toISOString(),
  };
  await saveBlock(block);
  return block;
}

// ── Cola de ventas ───────────────────────────────────────────────────
export async function queueSale(pending: PendingSale) {
  await offlineDb.set(OUTBOX, pending.client_uuid, pending);
  notifyPending();
}

function notifyPending() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('thanpos:pending'));
}

export async function listPendingSales(): Promise<PendingSale[]> {
  const rows = (await offlineDb.all<PendingSale>(OUTBOX)) ?? [];
  return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function countPendingSales(): Promise<number> {
  const rows = (await offlineDb.all<PendingSale>(OUTBOX)) ?? [];
  return rows.length;
}

export async function removePendingSale(clientUuid: string) {
  await offlineDb.del(OUTBOX, clientUuid);
  notifyPending();
}

/** Construye una venta local completa (para imprimir y mostrar sin servidor). */
export function buildLocalSale(input: {
  tenant: Tenant;
  settings: InvoiceSettings | null;
  lines: CartLine[];
  rate: number;
  taxRate: number;
  globalDiscountUsd: number;
  customer: Customer | null;
  cashierName: string;
  note: string;
  payments: Array<{ method: string; currency: 'USD' | 'VES'; amount: number; reference: string | null }>;
  invoiceNumber: number | null;
  clientUuid: string;
}): Sale {
  const totals = computeCart(input.lines, input.rate, { taxRate: input.taxRate, globalDiscountUsd: input.globalDiscountUsd });
  const prefix = input.settings?.invoice_prefix || 'F-';
  const code = input.invoiceNumber ? `${prefix}${String(input.invoiceNumber).padStart(6, '0')}` : `OFF-${input.clientUuid.slice(0, 6).toUpperCase()}`;
  const now = new Date().toISOString();
  const saleId = input.clientUuid;

  const saleItems: SaleItem[] = totals.lines.map((line) => ({
    id: uuid(),
    sale_id: saleId,
    tenant_id: input.tenant.id,
    product_id: line.line.productId,
    name: line.line.name,
    sku: line.line.sku,
    qty: line.line.qty,
    unit: line.line.unit,
    unit_price_usd: line.line.priceUsd,
    unit_price_bs: line.unitBs,
    tax_type: line.line.taxType,
    discount_usd: round2(line.discountBs / (input.rate || 1)),
    discount_bs: line.discountBs,
    subtotal_bs: line.netBs,
    tax_bs: line.line.taxType === 'G' ? round2((line.netBs * input.taxRate) / 100) : 0,
    total_bs: line.netBs,
    cost_usd: 0,
    total_usd: line.totalUsd,
  }));

  let paidBs = 0;
  const salePayments: SalePayment[] = input.payments.map((payment) => {
    const amountUsd = payment.currency === 'USD' ? payment.amount : round2(payment.amount / (input.rate || 1));
    const amountBs = payment.currency === 'USD' ? round2(payment.amount * input.rate) : payment.amount;
    paidBs += amountBs;
    return {
      id: uuid(),
      sale_id: saleId,
      tenant_id: input.tenant.id,
      method: payment.method as SalePayment['method'],
      currency: payment.currency,
      amount: payment.amount,
      amount_usd: amountUsd,
      amount_bs: amountBs,
      reference: payment.reference,
      created_at: now,
    };
  });

  return {
    id: saleId,
    tenant_id: input.tenant.id,
    invoice_number: input.invoiceNumber ?? 0,
    invoice_code: code,
    customer_id: input.customer?.id ?? null,
    customer_name: input.customer?.name ?? 'Consumidor final',
    customer_rif: input.customer?.rif ?? null,
    rate: input.rate,
    subtotal_bs: totals.subtotalBs,
    exempt_bs: totals.exemptBs,
    taxable_bs: totals.taxableBs,
    tax_bs: totals.taxBs,
    discount_bs: totals.discountBs,
    total_bs: totals.totalBs,
    total_usd: totals.totalUsd,
    paid_usd: round2(paidBs / (input.rate || 1)),
    change_bs: round2(Math.max(0, paidBs - totals.totalBs)),
    status: 'completada',
    cashier_name: input.cashierName,
    note: input.note || null,
    created_by: '',
    created_at: now,
    sale_items: saleItems,
    sale_payments: salePayments,
  };
}

export function payloadFromSale(sale: Sale, rate: number, customerId: string | null, note: string | null, cashierName: string): OfflineSalePayload {
  return {
    client_uuid: sale.id,
    items: (sale.sale_items ?? []).map((item) => ({
      product_id: item.product_id ?? '',
      qty: Number(item.qty),
      discount_bs: Number(item.discount_bs),
    })),
    payments: (sale.sale_payments ?? []).map((payment) => ({
      method: payment.method,
      currency: payment.currency,
      amount: Number(payment.amount),
      reference: payment.reference,
    })),
    rate,
    customer_id: customerId,
    note,
    cashier_name: cashierName,
    invoice_number: sale.invoice_number || null,
    created_at: sale.created_at,
  };
}

/**
 * Sincroniza las ventas pendientes. Devuelve cuántas se enviaron.
 * Es idempotente gracias a client_uuid: reintentar no duplica ventas.
 */
export async function syncPendingSales(): Promise<{ synced: number; failed: number; remaining: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0, remaining: await countPendingSales() };
  }
  const pending = await listPendingSales();
  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    try {
      const submit = (invoiceNumber: number | null) =>
        supabase.rpc('create_sale', {
          p_items: item.payload.items,
          p_payments: item.payload.payments,
          p_rate: item.payload.rate,
          p_customer_id: item.payload.customer_id,
          p_note: item.payload.note,
          p_cashier_name: item.payload.cashier_name,
          p_client_uuid: item.payload.client_uuid,
          p_invoice_number: invoiceNumber,
          p_created_at: item.payload.created_at,
          p_offline: true,
        });

      let { error } = await submit(item.payload.invoice_number);
      // Si el bloque reservado ya no existe o el número chocó, el servidor
      // asigna el siguiente correlativo disponible en lugar de perder la venta.
      if (error && /invoice_not_reserved|invoice_duplicate/i.test(error.message)) {
        ({ error } = await submit(null));
      }
      if (error && !/duplicate|already|existe/i.test(error.message)) throw error;
      await removePendingSale(item.client_uuid);
      synced += 1;
    } catch (error) {
      failed += 1;
      await offlineDb.set(OUTBOX, item.client_uuid, {
        ...item,
        attempts: item.attempts + 1,
        last_error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { synced, failed, remaining: await countPendingSales() };
}

export function applyStockToBundle(bundle: CachedTenantBundle, lines: CartLine[]): CachedTenantBundle {
  const products = bundle.products.map((product) => {
    const line = lines.find((item) => item.productId === product.id);
    if (!line) return product;
    return { ...product, stock: Math.max(0, Number(product.stock) - Number(line.qty)) };
  });
  return { ...bundle, products };
}

export async function decrementLocalStock(tenantId: string, lines: CartLine[]) {
  const bundle = await readBundle(tenantId);
  if (!bundle) return;
  await offlineDb.set(KV, `bundle:${tenantId}`, applyStockToBundle(bundle, lines));
}

export async function registerBackgroundSync() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const syncManager = (registration as ServiceWorkerRegistration & { sync?: { register: (tag: string) => Promise<void> } }).sync;
    await syncManager?.register('thanpos-sync-sales');
  } catch {
    // El navegador no soporta Background Sync; el intervalo de la app lo cubre.
  }
}

export function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}
